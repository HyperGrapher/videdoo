import { v } from 'convex/values';
import { accountKeys, parseAccountKey } from '@videdoo/shared';
import type { Id } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { requireRole } from './lib/auth';
import { checkLedgerIntegrity, postTransaction } from './lib/ledger';
import { lessonError } from './lib/lessonOps';

const ENTRY_LIMIT = 100;
const MIN_REASON = 5;
const MAX_REASON = 300;

/**
 * Finds accounts for the admin's ledger page. The text can be an account key, an id of a lesson,
 * package or payout (its escrow, holdback, package or payout account), or part of a person's name
 * or e-mail (their wallets).
 */
export const lookup = query({
  args: { text: v.string() },
  handler: async (ctx, { text }) => {
    await requireRole(ctx, 'admin');
    const needle = text.trim();
    if (needle.length === 0) return [];
    const keys = new Set<string>();
    if (parseAccountKey(needle)) keys.add(needle);

    const lessonId = ctx.db.normalizeId('lessons', needle);
    if (lessonId) {
      keys.add(accountKeys.escrow(lessonId));
      keys.add(accountKeys.holdback(lessonId));
    }
    const packageId = ctx.db.normalizeId('packages', needle);
    if (packageId) keys.add(accountKeys.package(packageId));
    const payoutId = ctx.db.normalizeId('payouts', needle);
    if (payoutId) keys.add(accountKeys.payout(payoutId));
    const userId = ctx.db.normalizeId('users', needle);

    const lower = needle.toLowerCase();
    const users = userId
      ? [await ctx.db.get(userId)]
      : (await ctx.db.query('users').order('desc').take(500)).filter(
          (user) =>
            user.displayName.toLowerCase().includes(lower) ||
            user.email.toLowerCase().includes(lower),
        );
    for (const user of users.slice(0, 20)) {
      if (!user) continue;
      keys.add(accountKeys.studentWallet(user._id));
      keys.add(accountKeys.teacherWallet(user._id));
    }
    // The platform's own accounts by name.
    if ('platform'.startsWith(lower) || 'clearing'.startsWith(lower)) {
      keys.add(accountKeys.platformRevenue);
      keys.add(accountKeys.platformPromo);
      keys.add(accountKeys.clearingSimulated);
    }

    const found = [];
    for (const key of keys) {
      const account = await ctx.db
        .query('ledgerAccounts')
        .withIndex('by_key', (q) => q.eq('key', key))
        .unique();
      if (!account) {
        // A wallet nobody has used yet has no account row: it is empty.
        const parsed = parseAccountKey(key);
        const wallet = parsed?.kind === 'student_wallet' || parsed?.kind === 'teacher_wallet';
        const ownerId =
          wallet && parsed.ownerId ? ctx.db.normalizeId('users', parsed.ownerId) : null;
        const owner = ownerId ? await ctx.db.get(ownerId) : null;
        if (wallet && owner) {
          found.push({ key, kind: parsed.kind, balanceCents: 0, ownerName: owner.displayName });
        } else if (
          parsed?.kind === 'platform_revenue' ||
          parsed?.kind === 'platform_promo' ||
          parsed?.kind === 'clearing'
        ) {
          found.push({ key, kind: parsed.kind, balanceCents: 0, ownerName: null });
        }
        continue;
      }
      const owner = account.ownerId ? await ctx.db.get(account.ownerId) : null;
      found.push({
        key: account.key,
        kind: account.kind,
        balanceCents: account.balanceCents,
        ownerName: owner?.displayName ?? null,
      });
    }
    return found;
  },
});

/** One account's balance and its latest movements, newest first, with what caused each. */
export const account = query({
  args: { key: v.string() },
  handler: async (ctx, { key }) => {
    await requireRole(ctx, 'admin');
    const account = await ctx.db
      .query('ledgerAccounts')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    if (!account) return null;
    const entries = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_account_createdAt', (q) => q.eq('accountKey', key))
      .order('desc')
      .take(ENTRY_LIMIT);
    const movements = await Promise.all(
      entries.map(async (entry) => {
        const transaction = await ctx.db.get(entry.transactionId);
        const actor = transaction?.actorId ? await ctx.db.get(transaction.actorId) : null;
        return {
          id: entry._id,
          amountCents: entry.amountCents,
          createdAt: entry.createdAt,
          type: transaction?.type ?? null,
          reason: transaction?.reason ?? null,
          lessonId: transaction?.lessonId ?? null,
          payoutId: transaction?.payoutId ?? null,
          actorName: actor?.displayName ?? null,
          idempotencyKey: transaction?.idempotencyKey ?? null,
        };
      }),
    );
    const owner = account.ownerId ? await ctx.db.get(account.ownerId) : null;
    return {
      key: account.key,
      kind: account.kind,
      balanceCents: account.balanceCents,
      ownerName: owner?.displayName ?? null,
      movements,
    };
  },
});

/** Re-adds the whole ledger and says whether it adds up (`ledger:verify` for the admin panel). */
export const verify = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, 'admin');
    const report = await checkLedgerIntegrity(ctx);
    return {
      ...report,
      ok:
        report.unbalancedTransactions.length === 0 &&
        report.wrongBalances.length === 0 &&
        report.illegalNegatives.length === 0 &&
        report.totalCents === 0,
    };
  },
});

/**
 * A manual correction on a person's wallet, against the goodwill account `platform:promo`
 * (positive adds credits to the wallet, negative takes them). The reason is required and stays on
 * the transaction and in the audit log. A wallet cannot be taken below zero.
 */
export const adjust = mutation({
  args: {
    accountKey: v.string(),
    amountCents: v.number(),
    reason: v.string(),
    requestKey: v.string(),
  },
  handler: async (ctx, { accountKey, amountCents, reason, requestKey }) => {
    const admin = await requireRole(ctx, 'admin');
    const parsed = parseAccountKey(accountKey);
    if (parsed?.kind !== 'student_wallet' && parsed?.kind !== 'teacher_wallet') {
      throw lessonError('INVALID_ACCOUNT');
    }
    if (!Number.isSafeInteger(amountCents) || amountCents === 0) {
      throw lessonError('INVALID_AMOUNT');
    }
    const text = reason.trim();
    if (text.length < MIN_REASON || text.length > MAX_REASON) throw lessonError('REASON_REQUIRED');
    const key = requestKey.trim();
    if (key.length < 8 || key.length > 80) throw lessonError('INVALID_AMOUNT');
    const owner = parsed.ownerId ? ctx.db.normalizeId('users', parsed.ownerId) : null;
    if (!owner || !(await ctx.db.get(owner))) throw lessonError('INVALID_ACCOUNT');

    const { transactionId, replayed } = await postTransaction(ctx, {
      type: 'admin_adjust',
      idempotencyKey: `admin_adjust:${admin._id}:${key}`,
      actorId: admin._id,
      reason: text,
      entries: [
        { accountKey, amountCents },
        { accountKey: accountKeys.platformPromo, amountCents: -amountCents },
      ],
    });
    if (!replayed) {
      await ctx.db.insert('auditLog', {
        actorId: admin._id,
        action: 'ledger.adjust',
        target: `ledgerAccounts:${accountKey}`,
        data: { amountCents, reason: text, transactionId },
        createdAt: Date.now(),
      });
    }
    return transactionId as Id<'ledgerTransactions'>;
  },
});
