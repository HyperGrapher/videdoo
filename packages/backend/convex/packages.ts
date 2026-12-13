import { v } from 'convex/values';
import {
  DAY_MS,
  PACKAGE_SIZES,
  accountKeys,
  addMonths,
  commissionKeyFor,
  effectiveExpiry,
  lessonPriceFor,
  packageExpiresAt,
  packagePrice,
  pickCommissionRate,
  type PackageSize,
} from '@videdoo/shared';
import { internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { internalMutation, mutation, query } from './_generated/server';
import { requireRole, requireUser } from './lib/auth';
import { postTransaction } from './lib/ledger';
import { lessonError, notify } from './lib/lessonOps';
import { getPolicy } from './lib/policy';

/** Buys a package of 5, 10, 15 or 20 lessons with one teacher; the price moves into a package account. */
export const buy = mutation({
  args: { teacherId: v.id('users'), durationMin: v.number(), size: v.number() },
  handler: async (ctx, { teacherId, durationMin, size }) => {
    const student = await requireRole(ctx, 'student');
    const now = Date.now();
    const policy = await getPolicy(ctx);
    if (teacherId === student._id) throw lessonError('OWN_LESSON');
    if (!(PACKAGE_SIZES as readonly number[]).includes(size)) throw lessonError('INVALID_SIZE');
    if (durationMin !== 25 && durationMin !== 50) throw lessonError('INVALID_DURATION');

    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', teacherId))
      .unique();
    if (!profile || !profile.visible) throw lessonError('TEACHER_UNAVAILABLE');
    const teacher = await ctx.db.get(teacherId);
    if (teacher?.status !== 'active') throw lessonError('TEACHER_UNAVAILABLE');
    const discount = profile.packageDiscounts[`pack${size as PackageSize}`];
    const single = lessonPriceFor(profile.prices, 'single', durationMin);
    if (discount === undefined || single === undefined) throw lessonError('NOT_OFFERED');

    const { priceCents } = packagePrice(single, size, discount);
    const campaigns = (
      await ctx.db
        .query('commissionCampaigns')
        .withIndex('by_active_startsAt', (q) => q.eq('active', true).lte('startsAt', now))
        .collect()
    )
      .filter((c) => c.endsAt > now)
      .map((c) => ({ ...c, _id: c._id as string }));
    const rate = pickCommissionRate({
      teacherRegisteredAt: profile.registeredAt,
      studentRegisteredAt: student.createdAt,
      key: commissionKeyFor('package', size as PackageSize),
      now,
      campaigns,
      defaults: policy.commissionBp,
    });

    const packageId = await ctx.db.insert('packages', {
      studentId: student._id,
      teacherId,
      durationMin,
      size,
      totalPriceCents: priceCents,
      remainingCents: priceCents,
      unitPriceCents: Math.floor(priceCents / size),
      singlePriceCents: single,
      commissionRateBp: rate.rateBp,
      ...(rate.campaignId ? { campaignId: rate.campaignId as Id<'commissionCampaigns'> } : {}),
      lessonsUsed: 0,
      purchasedAt: now,
      expiresAt: packageExpiresAt(now, policy.booking),
      remindedDays: [],
      status: 'active',
    });
    await postTransaction(ctx, {
      type: 'package_purchase',
      idempotencyKey: `package_purchase:${packageId}`,
      packageId,
      actorId: student._id,
      entries: [
        { accountKey: accountKeys.studentWallet(student._id), amountCents: -priceCents },
        { accountKey: accountKeys.package(packageId), amountCents: priceCents },
      ],
    });
    return packageId;
  },
});

/** The student's packages, active ones first. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query('packages')
      .withIndex('by_student', (q) => q.eq('studentId', user._id))
      .order('desc')
      .take(50);
    const out = [];
    for (const pkg of rows) {
      const teacher = await ctx.db.get(pkg.teacherId);
      out.push({
        // Only what the pages show: not the platform's cut (commissionRateBp, campaignId).
        _id: pkg._id,
        _creationTime: pkg._creationTime,
        teacherId: pkg.teacherId,
        durationMin: pkg.durationMin,
        size: pkg.size,
        totalPriceCents: pkg.totalPriceCents,
        remainingCents: pkg.remainingCents,
        unitPriceCents: pkg.unitPriceCents,
        lessonsUsed: pkg.lessonsUsed,
        purchasedAt: pkg.purchasedAt,
        expiresAt: pkg.expiresAt,
        extendedUntil: pkg.extendedUntil,
        status: pkg.status,
        teacherName: teacher?.displayName ?? '',
        lessonsLeft: pkg.size - pkg.lessonsUsed,
        expiry: effectiveExpiry(pkg),
        canExtend: pkg.status === 'active' && pkg.extendedUntil === undefined,
      });
    }
    return out.sort((a, b) => Number(b.status === 'active') - Number(a.status === 'active'));
  },
});

/** The student or the teacher can extend a package once, by the configured months (3). */
export const extend = mutation({
  args: { packageId: v.id('packages') },
  handler: async (ctx, { packageId }) => {
    const user = await requireUser(ctx);
    const pkg = await ctx.db.get(packageId);
    if (!pkg) throw lessonError('NOT_FOUND');
    if (pkg.studentId !== user._id && pkg.teacherId !== user._id) throw lessonError('FORBIDDEN');
    if (pkg.status !== 'active') throw lessonError('WRONG_STATUS');
    if (pkg.extendedUntil !== undefined) throw lessonError('ALREADY_EXTENDED');
    const policy = await getPolicy(ctx);
    await ctx.db.patch(packageId, {
      extendedUntil: addMonths(pkg.expiresAt, policy.booking.packageExtendMonths),
      // The reminders start over for the new date.
      remindedDays: [],
    });
  },
});

/**
 * Hourly: reminds the student 30 and 7 days before a package ends and expires the ones that ended.
 * Unused credits go back to the wallet. Re-pricing lessons that were already taught (plan/04
 * `package_expire`) needs completed lessons and arrives with M7.
 */
export const SWEEP_PAGE_SIZE = 100;

export const sweep = internalMutation({
  args: { cursor: v.optional(v.union(v.string(), v.null())), pageSize: v.optional(v.number()) },
  handler: async (ctx, args): Promise<number> => {
    const now = Date.now();
    const policy = await getPolicy(ctx);
    // Only packages that end within the longest reminder window can need work. The index is by the
    // original end date; an extended package has an effective end at or after it, so it is still
    // a candidate here and the exact check below decides.
    const horizon = now + Math.max(0, ...policy.booking.packageReminderDays) * DAY_MS;
    const page = await ctx.db
      .query('packages')
      .withIndex('by_status_expiresAt', (q) => q.eq('status', 'active').lte('expiresAt', horizon))
      .paginate({ numItems: args.pageSize ?? SWEEP_PAGE_SIZE, cursor: args.cursor ?? null });
    let expired = 0;
    for (const pkg of page.page) {
      const end = effectiveExpiry(pkg);
      if (end <= now) {
        if (pkg.remainingCents > 0) {
          await postTransaction(ctx, {
            type: 'package_expire',
            idempotencyKey: `package_expire:${pkg._id}`,
            packageId: pkg._id,
            reason: 'expired',
            entries: [
              { accountKey: accountKeys.package(pkg._id), amountCents: -pkg.remainingCents },
              {
                accountKey: accountKeys.studentWallet(pkg.studentId),
                amountCents: pkg.remainingCents,
              },
            ],
          });
        }
        await ctx.db.patch(pkg._id, { status: 'expired', remainingCents: 0 });
        await notify(ctx, pkg.studentId, 'package_expired', { packageId: pkg._id });
        expired++;
        continue;
      }
      // The reminder nearest to the end that has been reached and not sent yet.
      const reached = policy.booking.packageReminderDays
        .filter((days) => end - now <= days * DAY_MS && !pkg.remindedDays.includes(days))
        .sort((a, b) => a - b);
      if (reached.length > 0) {
        const days = reached[0]!;
        await notify(ctx, pkg.studentId, 'package_expiring', { packageId: pkg._id }, { days });
        await ctx.db.patch(pkg._id, { remindedDays: [...pkg.remindedDays, ...reached] });
      }
    }
    // The next page runs as its own mutation, so one run never grows with the number of packages.
    if (!page.isDone) {
      await ctx.scheduler.runAfter(0, internal.packages.sweep, {
        cursor: page.continueCursor,
        ...(args.pageSize === undefined ? {} : { pageSize: args.pageSize }),
      });
    }
    return expired;
  },
});
