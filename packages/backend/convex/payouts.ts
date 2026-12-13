import { v } from 'convex/values';
import { accountKeys } from '@videdoo/shared';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx } from './_generated/server';
import { requireRole } from './lib/auth';
import { getBalanceCents, postTransaction } from './lib/ledger';
import { lessonError, notify } from './lib/lessonOps';
import { getPolicy } from './lib/policy';

const MAX_REASON = 300;
const MAX_REF = 100;
const LIST_LIMIT = 100;

/**
 * A teacher's earnings page: what can be paid out, what is still held back, the requests and the
 * latest wallet movements. Teachers only.
 */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const policy = await getPolicy(ctx);
    const walletKey = accountKeys.teacherWallet(user._id);
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', user._id))
      .collect();
    let heldBackCents = 0;
    for (const lesson of lessons) {
      if (lesson.completedAt === undefined) continue;
      heldBackCents += await getBalanceCents(ctx, accountKeys.holdback(lesson._id));
    }
    const payouts = await ctx.db
      .query('payouts')
      .withIndex('by_teacher_requestedAt', (q) => q.eq('teacherId', user._id))
      .order('desc')
      .take(LIST_LIMIT);
    const entries = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_account_createdAt', (q) => q.eq('accountKey', walletKey))
      .order('desc')
      .take(30);
    const movements = await Promise.all(
      entries.map(async (entry) => {
        const transaction = await ctx.db.get(entry.transactionId);
        return {
          id: entry._id,
          type: transaction?.type ?? 'admin_adjust',
          amountCents: entry.amountCents,
          createdAt: entry.createdAt,
        };
      }),
    );
    return {
      balanceCents: await getBalanceCents(ctx, walletKey),
      heldBackCents,
      requestedCents: payouts
        .filter((payout) => payout.status === 'requested')
        .reduce((sum, payout) => sum + payout.amountCents, 0),
      paidCents: payouts
        .filter((payout) => payout.status === 'paid')
        .reduce((sum, payout) => sum + payout.amountCents, 0),
      minCents: policy.payoutMinCents,
      payouts: payouts.map((payout) => ({
        id: payout._id,
        amountCents: payout.amountCents,
        status: payout.status,
        requestedAt: payout.requestedAt,
        paidAt: payout.paidAt ?? null,
        rejectedAt: payout.rejectedAt ?? null,
        rejectReason: payout.rejectReason ?? null,
      })),
      movements,
    };
  },
});

/**
 * Asks for a payout. The credits move to `payout:<id>` at once, so they cannot be spent twice; an
 * admin then marks the request paid or rejects it (which returns the credits).
 */
export const request = mutation({
  args: { amountCents: v.number(), requestKey: v.string() },
  handler: async (ctx, { amountCents, requestKey }) => {
    const user = await requireRole(ctx, 'teacher');
    if (!Number.isSafeInteger(amountCents) || amountCents <= 0 || amountCents % 100 !== 0) {
      throw lessonError('INVALID_AMOUNT');
    }
    const key = requestKey.trim();
    if (key.length < 8 || key.length > 80) throw lessonError('INVALID_AMOUNT');
    const policy = await getPolicy(ctx);
    if (amountCents < policy.payoutMinCents) throw lessonError('BELOW_MINIMUM');

    const earlier = await ctx.db
      .query('payouts')
      .withIndex('by_teacher_requestedAt', (q) => q.eq('teacherId', user._id))
      .order('desc')
      .take(LIST_LIMIT);
    const same = earlier.find((payout) => payout.requestKey === key);
    if (same) return same._id;

    const payoutId = await ctx.db.insert('payouts', {
      teacherId: user._id,
      amountCents,
      method: 'simulated',
      status: 'requested',
      requestKey: key,
      requestedAt: Date.now(),
    });
    await postTransaction(ctx, {
      type: 'payout_request',
      idempotencyKey: `payout_request:${payoutId}`,
      payoutId,
      actorId: user._id,
      entries: [
        { accountKey: accountKeys.teacherWallet(user._id), amountCents: -amountCents },
        { accountKey: accountKeys.payout(payoutId), amountCents },
      ],
    });
    return payoutId;
  },
});

// --- Admin ---

/** Requests waiting for payment first (oldest first), or the paid or rejected ones, newest first. */
export const adminList = query({
  args: {
    status: v.optional(v.union(v.literal('requested'), v.literal('paid'), v.literal('rejected'))),
  },
  handler: async (ctx, { status }) => {
    await requireRole(ctx, 'admin');
    const wanted = status ?? 'requested';
    const rows = await ctx.db
      .query('payouts')
      .withIndex('by_status_requestedAt', (q) => q.eq('status', wanted))
      .order(wanted === 'requested' ? 'asc' : 'desc')
      .take(LIST_LIMIT);
    return await Promise.all(
      rows.map(async (payout) => {
        const teacher = await ctx.db.get(payout.teacherId);
        return {
          id: payout._id,
          teacherId: payout.teacherId,
          teacherName: teacher?.displayName ?? '',
          teacherEmail: teacher?.email ?? '',
          amountCents: payout.amountCents,
          status: payout.status,
          requestedAt: payout.requestedAt,
          paidAt: payout.paidAt ?? null,
          externalRef: payout.externalRef ?? null,
          rejectedAt: payout.rejectedAt ?? null,
          rejectReason: payout.rejectReason ?? null,
        };
      }),
    );
  },
});

async function requested(ctx: MutationCtx, payoutId: Id<'payouts'>): Promise<Doc<'payouts'>> {
  const payout = await ctx.db.get(payoutId);
  if (!payout) throw lessonError('NOT_FOUND');
  if (payout.status !== 'requested') throw lessonError('WRONG_STATUS');
  return payout;
}

/** The simulated payment went out: the credits leave the platform (`payout:<id>` → `clearing:simulated`). */
export const markPaid = mutation({
  args: { payoutId: v.id('payouts'), externalRef: v.optional(v.string()) },
  handler: async (ctx, { payoutId, externalRef }) => {
    const admin = await requireRole(ctx, 'admin');
    const payout = await requested(ctx, payoutId);
    const ref = externalRef?.trim().slice(0, MAX_REF);
    await postTransaction(ctx, {
      type: 'payout_paid',
      idempotencyKey: `payout_paid:${payoutId}`,
      payoutId,
      actorId: admin._id,
      ...(ref ? { externalRef: ref } : {}),
      entries: [
        { accountKey: accountKeys.payout(payoutId), amountCents: -payout.amountCents },
        { accountKey: accountKeys.clearingSimulated, amountCents: payout.amountCents },
      ],
    });
    const now = Date.now();
    await ctx.db.patch(payoutId, {
      status: 'paid',
      paidAt: now,
      paidBy: admin._id,
      ...(ref ? { externalRef: ref } : {}),
    });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: 'payout.paid',
      target: `payouts:${payoutId}`,
      data: { amountCents: payout.amountCents, teacherId: payout.teacherId },
      createdAt: now,
    });
    await notify(ctx, payout.teacherId, 'payout_paid');
  },
});

/** Turns a request down with a reason; the credits go back to the teacher's wallet. */
export const reject = mutation({
  args: { payoutId: v.id('payouts'), reason: v.string() },
  handler: async (ctx, { payoutId, reason }) => {
    const admin = await requireRole(ctx, 'admin');
    const payout = await requested(ctx, payoutId);
    const text = reason.trim();
    if (text.length === 0 || text.length > MAX_REASON) throw lessonError('REASON_REQUIRED');
    await postTransaction(ctx, {
      type: 'payout_reject',
      idempotencyKey: `payout_reject:${payoutId}`,
      payoutId,
      actorId: admin._id,
      reason: text,
      entries: [
        { accountKey: accountKeys.payout(payoutId), amountCents: -payout.amountCents },
        {
          accountKey: accountKeys.teacherWallet(payout.teacherId),
          amountCents: payout.amountCents,
        },
      ],
    });
    const now = Date.now();
    await ctx.db.patch(payoutId, {
      status: 'rejected',
      rejectedAt: now,
      rejectedBy: admin._id,
      rejectReason: text,
    });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: 'payout.rejected',
      target: `payouts:${payoutId}`,
      data: { amountCents: payout.amountCents, teacherId: payout.teacherId, reason: text },
      createdAt: now,
    });
    await notify(ctx, payout.teacherId, 'payout_rejected');
  },
});
