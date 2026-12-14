import { ConvexError, v } from 'convex/values';
import {
  compact,
  priceLimitsFor,
  rankingScore,
  validatePricing,
  type LessonPrices,
} from '@videdoo/shared';
import type { Doc } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { requireRole } from './lib/auth';
import { getPolicy } from './lib/policy';
import { publicReadUrl, r2Config } from './lib/r2';
import { fromPriceCents, isListed, toPublicCard } from './lib/teachers';
import {
  learnableLanguageValidator,
  lessonPricesValidator,
  packageDiscountsValidator,
  specialtyValidator,
  teacherTypeValidator,
} from './lib/validators';

const MAX_RESULTS = 60;

/**
 * Public teacher search (no sign-in needed). Filters run in memory: the launch size is about 50
 * teachers, so a few hundred rows at most. Availability filters arrive with availability (M4) and
 * "recommended" is the ranking score (rating, on-time uploads, new-teacher boost) when there is no
 * search text, and the best text match when there is one. Teachers hidden by the reliability
 * check are not `listed`, so they never get here.
 */
export const search = query({
  args: {
    q: v.optional(v.string()),
    language: v.optional(learnableLanguageValidator),
    type: v.optional(teacherTypeValidator),
    specialty: v.optional(specialtyValidator),
    speaks: v.optional(learnableLanguageValidator),
    minPriceCents: v.optional(v.number()),
    maxPriceCents: v.optional(v.number()),
    sort: v.optional(
      v.union(v.literal('recommended'), v.literal('priceAsc'), v.literal('priceDesc')),
    ),
  },
  handler: async (ctx, args) => {
    const text = args.q?.trim().slice(0, 100);
    const rows: Doc<'teacherProfiles'>[] = text
      ? await ctx.db
          .query('teacherProfiles')
          .withSearchIndex('search_text', (q) => q.search('searchText', text).eq('listed', true))
          .take(200)
      : await ctx.db
          .query('teacherProfiles')
          .withIndex('by_listed', (q) => q.eq('listed', true))
          .order('desc')
          .take(200);

    // A suspended or missing account is not listed.
    const owners = new Map<string, Doc<'users'> | null>();
    for (const profile of rows) {
      owners.set(profile.userId, await ctx.db.get(profile.userId));
    }

    const matches = rows.filter((profile) => {
      if (owners.get(profile.userId)?.status !== 'active') return false;
      if (args.language && !profile.teachingLanguages.some((l) => l.code === args.language))
        return false;
      if (args.type && profile.type !== args.type) return false;
      if (args.specialty && !profile.specialties.includes(args.specialty)) return false;
      if (
        args.speaks &&
        !profile.spokenLanguages.some((l) => l.code === args.speaks) &&
        !profile.teachingLanguages.some((l) => l.code === args.speaks)
      ) {
        return false;
      }
      const from = fromPriceCents(profile.prices);
      if (from === undefined) return false;
      if (args.minPriceCents !== undefined && from < args.minPriceCents) return false;
      if (args.maxPriceCents !== undefined && from > args.maxPriceCents) return false;
      return true;
    });

    const sort = args.sort ?? 'recommended';
    if (sort === 'recommended' && !text) {
      const now = Date.now();
      const score = (profile: Doc<'teacherProfiles'>) =>
        rankingScore({
          ratingAvg: profile.stats.ratingAvg,
          ratingCount: profile.stats.ratingCount,
          onTimeUploadRate:
            profile.stats.lessonsTaught === 0 ? null : profile.stats.onTimeUploadRate,
          registeredAt: profile.registeredAt,
          now,
        });
      matches.sort((a, b) => score(b) - score(a) || b.registeredAt - a.registeredAt);
    } else if (sort !== 'recommended') {
      const direction = sort === 'priceAsc' ? 1 : -1;
      matches.sort(
        (a, b) => direction * ((fromPriceCents(a.prices) ?? 0) - (fromPriceCents(b.prices) ?? 0)),
      );
    }

    const config = r2Config();
    const items = await Promise.all(
      matches
        .slice(0, MAX_RESULTS)
        .map(async (profile) => toPublicCard(profile, owners.get(profile.userId) ?? null, config)),
    );
    return { items, total: matches.length };
  },
});

/** One teacher's public profile (no sign-in needed); null when it does not exist or is not listed. */
export const get = query({
  args: { teacherId: v.string() },
  handler: async (ctx, { teacherId }) => {
    const id = ctx.db.normalizeId('teacherProfiles', teacherId);
    const profile = id ? await ctx.db.get(id) : null;
    if (!profile || !profile.listed) return null;
    const owner = await ctx.db.get(profile.userId);
    if (owner?.status !== 'active') return null;
    const config = r2Config();
    const card = await toPublicCard(profile, owner, config);
    const policy = await getPolicy(ctx);
    return {
      ...card,
      about: profile.about,
      packageDiscounts: profile.packageDiscounts,
      maxPackageDiscountPct: policy.maxPackageDiscountPct,
    };
  },
});

/** The teacher's own profile, for the pricing page. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (!profile) return null;
    return {
      _id: profile._id,
      type: profile.type,
      prices: profile.prices,
      packageDiscounts: profile.packageDiscounts,
      offersTrial: profile.offersTrial,
      visible: profile.visible,
      listed: profile.listed,
      /** The zone the calendar hours are in; teaching pages show times in it. */
      timeZone: profile.timeZone,
      /** The profile photo, for the avatar in the top bar (null without one or without R2). */
      photoUrl: await publicReadUrl(r2Config(), profile.photoKey),
    };
  },
});

/** Sets prices, trial and package discounts after checking them against the limits of the teacher type. */
export const updatePricing = mutation({
  args: {
    prices: lessonPricesValidator,
    packageDiscounts: packageDiscountsValidator,
    offersTrial: v.boolean(),
  },
  handler: async (ctx, { prices, packageDiscounts, offersTrial }) => {
    const user = await requireRole(ctx, 'teacher');
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (!profile) throw new ConvexError({ code: 'NO_PROFILE' });

    const policy = await getPolicy(ctx);
    const issues = validatePricing(
      { prices, discounts: packageDiscounts, offersTrial },
      priceLimitsFor(policy, profile.type),
      policy.maxPackageDiscountPct,
    );
    if (issues.length > 0)
      throw new ConvexError({
        code: 'INVALID_PRICING',
        issues: issues.map(({ field, code }) => ({ field: String(field), code })),
      });

    const stored: LessonPrices = compact({
      lesson25: prices.lesson25,
      lesson50: prices.lesson50,
      trial25: offersTrial ? prices.trial25 : undefined,
      trial50: offersTrial ? prices.trial50 : undefined,
    });
    await ctx.db.patch(profile._id, {
      prices: stored,
      packageDiscounts: compact(packageDiscounts),
      offersTrial,
      listed: isListed({ visible: profile.visible, prices: stored }),
    });
  },
});
