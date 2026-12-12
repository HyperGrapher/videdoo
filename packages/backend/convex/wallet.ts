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

/** Wallet movements, newest first. */
export const history = query({
  args: { paginationOpts: paginationOptsValidator },
  handler: async (ctx, { paginationOpts }) => {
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
        return {
          _id: entry._id,
          type: transaction.type,
          reason: transaction.reason,
          amountCents: entry.amountCents,
          createdAt: entry.createdAt,
        };
      }),
    );
    return { ...page, page: items };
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
