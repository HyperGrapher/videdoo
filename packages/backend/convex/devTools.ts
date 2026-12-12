import { v } from 'convex/values';
import { accountKeys } from '@videdoo/shared';
import type { Id } from './_generated/dataModel';
import { internalMutation, type MutationCtx } from './_generated/server';
import { roleValidator } from './lib/validators';

// Internal functions: not callable from the browser, only with a deploy key
// (`npx convex run devTools:setRoles ...`). Used by the e2e tests, which cannot click through
// the Convex dashboard. Granting admin by hand in the dashboard stays the real process.

export const setRoles = internalMutation({
  args: { clerkId: v.string(), roles: v.array(roleValidator) },
  handler: async (ctx, { clerkId, roles }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    await ctx.db.patch(user._id, { roles });
    return true;
  },
});

/**
 * Removes every ledger transaction that touches one of the user's wallets, undoing its effect on
 * the other accounts (e.g. `clearing:simulated`), so the books still balance. Test users only.
 */
async function purgeWalletLedger(ctx: MutationCtx, userId: Id<'users'>) {
  const walletKeys = [accountKeys.studentWallet(userId), accountKeys.teacherWallet(userId)];
  const transactionIds = new Set<Id<'ledgerTransactions'>>();
  for (const key of walletKeys) {
    const entries = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_account_createdAt', (q) => q.eq('accountKey', key))
      .collect();
    for (const entry of entries) transactionIds.add(entry.transactionId);
  }

  for (const transactionId of transactionIds) {
    const entries = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_transaction', (q) => q.eq('transactionId', transactionId))
      .collect();
    for (const entry of entries) {
      const account = await ctx.db
        .query('ledgerAccounts')
        .withIndex('by_key', (q) => q.eq('key', entry.accountKey))
        .unique();
      if (account) {
        await ctx.db.patch(account._id, { balanceCents: account.balanceCents - entry.amountCents });
      }
      await ctx.db.delete(entry._id);
    }
    await ctx.db.delete(transactionId);
  }

  for (const key of walletKeys) {
    const account = await ctx.db
      .query('ledgerAccounts')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    if (account) await ctx.db.delete(account._id);
  }
}

export const deleteUser = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    await purgeWalletLedger(ctx, user._id);
    await ctx.db.delete(user._id);
    return true;
  },
});
