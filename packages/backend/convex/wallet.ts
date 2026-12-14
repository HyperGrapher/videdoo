import { ConvexError, v } from 'convex/values';
import { paginationOptsValidator } from 'convex/server';
import { accountKeys, creditsToCents } from '@videdoo/shared';
import { mutation, query } from './_generated/server';
import { requireRole } from './lib/auth';
import { getBalanceCents, postTransaction } from './lib/ledger';
import { getPolicy } from './lib/policy';

/** The signed-in student's spendable balance, in credit cents. */
export const summary = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'student');
    return { balanceCents: await getBalanceCents(ctx, accountKeys.studentWallet(user._id)) };
  },
});

/** Lesson statuses whose price still sits in escrow, waiting for the lesson to finish. */
const HELD_STATUSES = new Set([
  'requested',
  'confirmed',
  'live',
  'awaiting_confirmation',
  'in_issue',
]);

/**
 * The wallet page's tiles (design spec §8.10): credits held for booked lessons (what is in their
 * escrow), how many requests wait for the teacher, and credits left in active packages.
 */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'student');
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', user._id))
      .order('desc')
      .take(200);
    const held = lessons.filter((lesson) => HELD_STATUSES.has(lesson.status));
    const heldBalances = await Promise.all(
      held.map((lesson) => getBalanceCents(ctx, accountKeys.escrow(lesson._id))),
    );
    const packages = await ctx.db
      .query('packages')
      .withIndex('by_student', (q) => q.eq('studentId', user._id))
      .take(100);
    const active = packages.filter((pkg) => pkg.status === 'active');
    return {
      heldCents: heldBalances.reduce((sum, cents) => sum + cents, 0),
      heldLessons: held.length,
      requestsWaiting: held.filter((lesson) => lesson.status === 'requested').length,
      packagesCents: active.reduce((sum, pkg) => sum + pkg.remainingCents, 0),
      activePackages: active.length,
    };
  },
});

/** The history tabs: which transaction types each one shows. */
export const HISTORY_FILTERS = {
  lessons: [
    'escrow_hold',
    'escrow_release',
    'holdback_release',
    'holdback_penalty',
    'package_purchase',
    'package_book',
    'package_expire',
  ],
  topups: ['topup'],
  refunds: ['escrow_refund', 'issue_split'],
} as const;

/** Wallet movements, newest first; `filter` keeps one tab's types (a page can then be shorter). */
export const history = query({
  args: {
    paginationOpts: paginationOptsValidator,
    filter: v.optional(v.union(v.literal('lessons'), v.literal('topups'), v.literal('refunds'))),
  },
  handler: async (ctx, { paginationOpts, filter }) => {
    const user = await requireRole(ctx, 'student');
    const page = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_account_createdAt', (q) =>
        q.eq('accountKey', accountKeys.studentWallet(user._id)),
      )
      .order('desc')
      .paginate(paginationOpts);

    const items = await Promise.all(
      page.page.map(async (entry) => {
        const transaction = await ctx.db.get(entry.transactionId);
        // An entry always belongs to a transaction; a missing one means the ledger is broken, which
        // must not look like a normal admin change.
        if (!transaction) throw new ConvexError({ code: 'LEDGER_BROKEN' });
        // Who the movement was with: the lesson's or the package's teacher.
        const lesson = transaction.lessonId ? await ctx.db.get(transaction.lessonId) : null;
        const pkg = transaction.packageId ? await ctx.db.get(transaction.packageId) : null;
        const teacherId = lesson?.teacherId ?? pkg?.teacherId;
        const teacher = teacherId ? await ctx.db.get(teacherId) : null;
        return {
          teacherName: teacher?.displayName ?? null,
          lessonStartsAt: lesson?.startsAt ?? null,
          _id: entry._id,
          type: transaction.type,
          reason: transaction.reason,
          amountCents: entry.amountCents,
          createdAt: entry.createdAt,
        };
      }),
    );
    const allowed: readonly string[] | null = filter ? HISTORY_FILTERS[filter] : null;
    return {
      ...page,
      page: allowed ? items.filter((item) => allowed.includes(item.type)) : items,
    };
  },
});

/**
 * Simulated top-up (plan/04): the fake checkout always succeeds, so this posts
 * `clearing:simulated` -N / `student wallet` +N. The browser sends a key per checkout attempt, so a
 * double click or a retry after a lost response adds the credits once.
 *
 * `simulateFailure` is the development switch for the failure path; nothing is written then.
 */
export const topUp = mutation({
  args: {
    credits: v.number(),
    idempotencyKey: v.string(),
    simulateFailure: v.optional(v.boolean()),
  },
  handler: async (ctx, { credits, idempotencyKey, simulateFailure }) => {
    const user = await requireRole(ctx, 'student');
    const policy = await getPolicy(ctx);

    if (!policy.topUpPacksCredits.includes(credits)) {
      throw new ConvexError({ code: 'INVALID_PACK' });
    }
    if (idempotencyKey.length < 8 || idempotencyKey.length > 100) {
      throw new ConvexError({ code: 'INVALID_KEY' });
    }
    if (simulateFailure) throw new ConvexError({ code: 'PAYMENT_FAILED' });

    const cents = creditsToCents(credits);
    const { replayed } = await postTransaction(ctx, {
      type: 'topup',
      idempotencyKey: `topup:${user._id}:${idempotencyKey}`,
      actorId: user._id,
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -cents },
        { accountKey: accountKeys.studentWallet(user._id), amountCents: cents },
      ],
    });
    return {
      balanceCents: await getBalanceCents(ctx, accountKeys.studentWallet(user._id)),
      replayed,
    };
  },
});
