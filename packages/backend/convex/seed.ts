import { v, type Infer } from 'convex/values';
import { accountKeys, defaultCurrencyFor, splitLessonPrice } from '@videdoo/shared';
import { assertDevTools } from './devTools';
import { internalMutation, type MutationCtx } from './_generated/server';
import { postTransaction } from './lib/ledger';
import { getPolicy } from './lib/policy';
import { r2Config, uploadUrl } from './lib/r2';
import {
  commissionRatesValidator,
  learningEntryValidator,
  lessonPricesValidator,
  packageDiscountsValidator,
  specialtyValidator,
  spokenLanguageValidator,
  teacherTypeValidator,
  teachingLanguageValidator,
  uiLanguageValidator,
} from './lib/validators';

// Demo data for a development deployment (`pnpm seed`, scripts/seed.mjs). Demo accounts have a
// clerkId that starts with `seed_`: nobody can sign in as them, they only fill the marketplace.
// `pnpm seed:accounts` (scripts/seed-accounts.mjs) also fills a few accounts that can be signed
// into; their clerkId is the Clerk user id.
// Every handler needs DEV_TOOLS=on, like the other dev tools. Faker lives in the script, not here,
// so it stays out of the Convex bundle.

export const DEMO_PREFIX = 'seed_';
export const DEMO_CAMPAIGN = 'Demo: welcome new teachers';

/** Clerk's own user ids. `pnpm seed:accounts` makes real Clerk users, which can be signed into. */
export const LOGIN_PREFIX = 'user_';

function assertDemoId(clerkId: string) {
  if (!clerkId.startsWith(DEMO_PREFIX) && !clerkId.startsWith(LOGIN_PREFIX)) {
    throw new Error(`Demo accounts start with ${DEMO_PREFIX} (or are a Clerk ${LOGIN_PREFIX}id)`);
  }
}

/** A signed upload URL for a demo file under `seed/` (avatars and the placeholder intro video). */
export const signedPut = internalMutation({
  args: { key: v.string(), contentType: v.string(), size: v.number() },
  handler: async (_ctx, { key, contentType, size }) => {
    assertDevTools();
    if (!key.startsWith('seed/') || key.includes('..')) throw new Error('Demo files live in seed/');
    const config = r2Config();
    if (!config) return null;
    return await uploadUrl(config, key, contentType, size);
  },
});

const accountFields = {
  clerkId: v.string(),
  email: v.string(),
  displayName: v.string(),
  timeZone: v.string(),
  uiLanguage: uiLanguageValidator,
  createdAt: v.number(),
};

async function upsertUser(
  ctx: MutationCtx,
  args: {
    clerkId: string;
    email: string;
    displayName: string;
    timeZone: string;
    uiLanguage: 'tr' | 'en';
    createdAt: number;
  },
  roles: ('student' | 'teacher')[],
  learning: Infer<typeof learningEntryValidator>[] = [],
) {
  assertDemoId(args.clerkId);
  const existing = await ctx.db
    .query('users')
    .withIndex('by_clerkId', (q) => q.eq('clerkId', args.clerkId))
    .unique();
  const doc = {
    clerkId: args.clerkId,
    email: args.email,
    displayName: args.displayName,
    roles,
    uiLanguage: args.uiLanguage,
    timeZone: args.timeZone,
    displayCurrency: defaultCurrencyFor(args.uiLanguage),
    birthDateConfirmed18: true,
    learning,
    status: 'active' as const,
    createdAt: args.createdAt,
  };
  if (existing) {
    await ctx.db.patch(existing._id, doc);
    return existing._id;
  }
  return await ctx.db.insert('users', { ...doc, calendarFeedToken: crypto.randomUUID() });
}

/** Creates or updates one demo teacher with a listed profile and weekly hours. */
export const upsertTeacher = internalMutation({
  args: {
    ...accountFields,
    type: teacherTypeValidator,
    teachingLanguages: v.array(teachingLanguageValidator),
    spokenLanguages: v.array(spokenLanguageValidator),
    headline: v.string(),
    about: v.string(),
    specialties: v.array(specialtyValidator),
    photoKey: v.string(),
    introVideoKey: v.string(),
    minNoticeMinutes: v.number(),
    bufferMinutes: v.number(),
    instantBooking: v.boolean(),
    prices: lessonPricesValidator,
    packageDiscounts: packageDiscountsValidator,
    offersTrial: v.boolean(),
    stats: v.object({
      lessonsTaught: v.number(),
      students: v.number(),
      ratingAvg: v.number(),
      ratingCount: v.number(),
      attendanceRate: v.number(),
      cancellationRate: v.number(),
      onTimeUploadRate: v.number(),
      responseMinutesMedian: v.number(),
    }),
    rules: v.array(
      v.object({ weekday: v.number(), startMinute: v.number(), endMinute: v.number() }),
    ),
  },
  handler: async (ctx, args) => {
    assertDevTools();
    const userId = await upsertUser(ctx, args, ['student', 'teacher']);
    const profile = {
      userId,
      type: args.type,
      teachingLanguages: args.teachingLanguages,
      spokenLanguages: args.spokenLanguages,
      headline: args.headline,
      about: args.about,
      searchText: `${args.headline}\n${args.about}`,
      introVideoKey: args.introVideoKey,
      photoKey: args.photoKey,
      specialties: args.specialties,
      timeZone: args.timeZone,
      minNoticeMinutes: args.minNoticeMinutes,
      bufferMinutes: args.bufferMinutes,
      instantBooking: args.instantBooking,
      prices: args.prices,
      packageDiscounts: args.packageDiscounts,
      offersTrial: args.offersTrial,
      visible: true,
      listed: true,
      stats: args.stats,
      registeredAt: args.createdAt,
    };
    const existing = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (existing) await ctx.db.patch(existing._id, profile);
    else await ctx.db.insert('teacherProfiles', profile);

    const oldRules = await ctx.db
      .query('availabilityRules')
      .withIndex('by_teacher', (q) => q.eq('teacherId', userId))
      .collect();
    for (const rule of oldRules) await ctx.db.delete(rule._id);
    for (const rule of args.rules)
      await ctx.db.insert('availabilityRules', { teacherId: userId, ...rule });
    return userId;
  },
});

/** Creates or updates one demo student and tops the wallet up to `credits` (once per account). */
export const upsertStudent = internalMutation({
  args: {
    ...accountFields,
    learning: v.array(learningEntryValidator),
    credits: v.number(),
  },
  handler: async (ctx, args) => {
    assertDevTools();
    const userId = await upsertUser(ctx, args, ['student'], args.learning);
    const cents = Math.round(args.credits * 100);
    if (cents > 0) {
      await postTransaction(ctx, {
        type: 'topup',
        idempotencyKey: `seed:topup:${userId}`,
        actorId: userId,
        entries: [
          { accountKey: accountKeys.clearingSimulated, amountCents: -cents },
          { accountKey: accountKeys.studentWallet(userId), amountCents: cents },
        ],
      });
    }
    return userId;
  },
});

const HOUR = 60 * 60 * 1000;

/**
 * Gives one demo student a lesson history with one demo teacher: finished lessons (money moved
 * through escrow to the teacher, with ratings and optionally a public review), a cancelled one
 * (refunded) and an upcoming one (held in escrow). Times are backdated, ledger rows included.
 * Does nothing when the pair already has lessons, so a second `pnpm seed` adds no duplicates.
 * Teachers without history stay "newly registered".
 */
export const upsertHistory = internalMutation({
  args: {
    teacherClerkId: v.string(),
    studentClerkId: v.string(),
    lessons: v.array(
      v.object({
        outcome: v.union(v.literal('completed'), v.literal('cancelled'), v.literal('upcoming')),
        startsAt: v.number(),
        durationMin: v.union(v.literal(25), v.literal(50)),
        stars: v.optional(v.number()),
      }),
    ),
    review: v.optional(v.object({ stars: v.number(), body: v.string() })),
  },
  handler: async (ctx, args) => {
    assertDevTools();
    assertDemoId(args.teacherClerkId);
    assertDemoId(args.studentClerkId);
    const byClerk = async (clerkId: string) =>
      await ctx.db
        .query('users')
        .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
        .unique();
    const teacher = await byClerk(args.teacherClerkId);
    const student = await byClerk(args.studentClerkId);
    if (!teacher || !student) return 0;
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', teacher._id))
      .unique();
    if (!profile) return 0;
    const existing = await ctx.db
      .query('lessons')
      .withIndex('by_student_teacher', (q) =>
        q.eq('studentId', student._id).eq('teacherId', teacher._id),
      )
      .first();
    if (existing) return 0;

    const policy = await getPolicy(ctx);
    const commissionRateBp = policy.commissionBp.single;
    const post = async (
      input: Parameters<typeof postTransaction>[1],
      at: number,
    ): Promise<void> => {
      const { transactionId } = await postTransaction(ctx, input);
      await ctx.db.patch(transactionId, { createdAt: at });
      const entries = await ctx.db
        .query('ledgerEntries')
        .withIndex('by_transaction', (q) => q.eq('transactionId', transactionId))
        .collect();
      for (const entry of entries) await ctx.db.patch(entry._id, { createdAt: at });
    };
    const priceOf = (minutes: number) => {
      const price = minutes === 25 ? profile.prices.lesson25 : profile.prices.lesson50;
      if (price === undefined) throw new Error(`Teacher has no ${minutes} minute price`);
      return price;
    };

    // The student paid for all of it up front (the demo wallet already holds the usual top-up).
    const earliest = Math.min(...args.lessons.map((lesson) => lesson.startsAt));
    const total = args.lessons.reduce((sum, lesson) => sum + priceOf(lesson.durationMin), 0);
    await post(
      {
        type: 'topup',
        idempotencyKey: `seed:history-topup:${student._id}:${teacher._id}`,
        actorId: student._id,
        entries: [
          { accountKey: accountKeys.clearingSimulated, amountCents: -total },
          { accountKey: accountKeys.studentWallet(student._id), amountCents: total },
        ],
      },
      earliest - 4 * 24 * HOUR,
    );

    for (const item of args.lessons) {
      const priceCents = priceOf(item.durationMin);
      const endsAt = item.startsAt + item.durationMin * 60 * 1000;
      const bookedAt = item.startsAt - 3 * 24 * HOUR;
      const status =
        item.outcome === 'completed'
          ? 'completed'
          : item.outcome === 'cancelled'
            ? 'cancelled_by_student'
            : 'confirmed';
      const lessonId = await ctx.db.insert('lessons', {
        teacherId: teacher._id,
        studentId: student._id,
        teacherProfileId: profile._id,
        language: profile.teachingLanguages[0]!.code,
        kind: 'single',
        durationMin: item.durationMin,
        startsAt: item.startsAt,
        endsAt,
        priceCents,
        commissionRateBp,
        status,
        acceptedAt: bookedAt + HOUR,
        ...(item.outcome === 'cancelled'
          ? {
              cancelledAt: item.startsAt - 2 * 24 * HOUR,
              cancelledBy: 'student' as const,
              cancelReason: 'Something came up',
            }
          : {}),
        ...(item.outcome === 'completed'
          ? {
              endedAt: endsAt,
              verified: true,
              completedAt: endsAt + 24 * HOUR,
              completedBy: 'student' as const,
            }
          : {}),
        revision: 1,
        createdAt: bookedAt,
      });
      await post(
        {
          type: 'escrow_hold',
          idempotencyKey: `escrow_hold:${lessonId}`,
          lessonId,
          actorId: student._id,
          entries: [
            { accountKey: accountKeys.studentWallet(student._id), amountCents: -priceCents },
            { accountKey: accountKeys.escrow(lessonId), amountCents: priceCents },
          ],
        },
        bookedAt,
      );
      if (item.outcome === 'cancelled') {
        await post(
          {
            type: 'escrow_refund',
            idempotencyKey: `escrow_refund:${lessonId}`,
            lessonId,
            actorId: student._id,
            reason: 'cancelled_by_student',
            entries: [
              { accountKey: accountKeys.escrow(lessonId), amountCents: -priceCents },
              { accountKey: accountKeys.studentWallet(student._id), amountCents: priceCents },
            ],
          },
          item.startsAt - 2 * 24 * HOUR,
        );
      }
      if (item.outcome === 'completed') {
        const split = splitLessonPrice(priceCents, commissionRateBp, policy.holdbackBp);
        const releasedAt = endsAt + 24 * HOUR;
        await post(
          {
            type: 'escrow_release',
            idempotencyKey: `escrow_release:${lessonId}`,
            lessonId,
            entries: [
              { accountKey: accountKeys.escrow(lessonId), amountCents: -priceCents },
              {
                accountKey: accountKeys.teacherWallet(teacher._id),
                amountCents: split.teacherCents,
              },
              { accountKey: accountKeys.holdback(lessonId), amountCents: split.holdbackCents },
              { accountKey: accountKeys.platformRevenue, amountCents: split.commissionCents },
            ].filter((entry) => entry.amountCents !== 0),
          },
          releasedAt,
        );
        if (split.holdbackCents > 0) {
          await post(
            {
              type: 'holdback_release',
              idempotencyKey: `holdback_release:${lessonId}`,
              lessonId,
              entries: [
                { accountKey: accountKeys.holdback(lessonId), amountCents: -split.holdbackCents },
                {
                  accountKey: accountKeys.teacherWallet(teacher._id),
                  amountCents: split.holdbackCents,
                },
              ],
            },
            releasedAt + 2 * HOUR,
          );
        }
        if (item.stars) {
          await ctx.db.insert('lessonRatings', {
            lessonId,
            studentId: student._id,
            teacherId: teacher._id,
            stars: item.stars,
            createdAt: releasedAt,
          });
        }
      }
    }

    if (args.review) {
      const last = Math.max(...args.lessons.map((lesson) => lesson.startsAt));
      const at = Math.min(last, Date.now() - 2 * 24 * HOUR) + 3 * HOUR;
      await ctx.db.insert('reviews', {
        teacherId: teacher._id,
        studentId: student._id,
        stars: args.review.stars,
        body: args.review.body,
        blockedContent: false,
        status: 'visible',
        createdAt: at,
        updatedAt: at,
      });
    }

    // The profile's numbers follow the real ratings now.
    const ratings = await ctx.db
      .query('lessonRatings')
      .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', teacher._id))
      .collect();
    if (ratings.length > 0) {
      const sum = ratings.reduce((acc, row) => acc + row.stars, 0);
      await ctx.db.patch(profile._id, {
        stats: {
          ...profile.stats,
          ratingCount: ratings.length,
          ratingAvg: Math.round((sum / ratings.length) * 10) / 10,
        },
      });
    }
    return args.lessons.length;
  },
});

/** One demo commission campaign, so the admin page has something to show. */
export const upsertCampaign = internalMutation({
  args: { rates: commissionRatesValidator },
  handler: async (ctx, { rates }) => {
    assertDevTools();
    const existing = (await ctx.db.query('commissionCampaigns').collect()).find(
      (row) => row.name === DEMO_CAMPAIGN,
    );
    const now = Date.now();
    const doc = {
      name: DEMO_CAMPAIGN,
      startsAt: now - 7 * 24 * 60 * 60 * 1000,
      endsAt: now + 90 * 24 * 60 * 60 * 1000,
      eligibility: { teacherRegisteredWithinDays: 60 },
      rates,
      active: true,
      createdAt: now,
    };
    if (existing) await ctx.db.patch(existing._id, doc);
    else await ctx.db.insert('commissionCampaigns', doc);
  },
});

/** The clerkIds of every demo account (the script deletes them one by one with `devTools:deleteUser`). */
export const demoAccounts = internalMutation({
  args: {},
  handler: async (ctx) => {
    assertDevTools();
    const users = await ctx.db.query('users').collect();
    return users.filter((user) => user.clerkId.startsWith(DEMO_PREFIX)).map((user) => user.clerkId);
  },
});

export const removeCampaign = internalMutation({
  args: {},
  handler: async (ctx) => {
    assertDevTools();
    let removed = 0;
    for (const row of await ctx.db.query('commissionCampaigns').collect()) {
      if (row.name !== DEMO_CAMPAIGN) continue;
      await ctx.db.delete(row._id);
      removed++;
    }
    return removed;
  },
});
