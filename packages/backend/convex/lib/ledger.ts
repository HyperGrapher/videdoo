import { ConvexError } from 'convex/values';
import {
  LEDGER_TRANSACTION_TYPES,
  mayGoNegative,
  parseAccountKey,
  type LedgerTransactionType,
} from '@videdoo/shared';
import type { Doc, Id } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

/** Error codes of ConvexError data.code thrown by the ledger. */
export type LedgerErrorCode =
  | 'INVALID_TRANSACTION'
  | 'NOT_ZERO_SUM'
  | 'IDEMPOTENCY_CONFLICT'
  | 'INSUFFICIENT_FUNDS'
  | 'NEGATIVE_BALANCE';

export function ledgerError(
  code: LedgerErrorCode,
  detail?: string,
): ConvexError<{ code: LedgerErrorCode; detail?: string }> {
  return new ConvexError({ code, ...(detail === undefined ? {} : { detail }) });
}

export interface LedgerEntryInput {
  accountKey: string;
  /** Positive adds to the account, negative takes from it. */
  amountCents: number;
}

export interface PostTransactionInput {
  type: LedgerTransactionType;
  idempotencyKey: string;
  entries: LedgerEntryInput[];
  actorId?: Id<'users'>;
  lessonId?: Id<'lessons'>;
  packageId?: Id<'packages'>;
  payoutId?: Id<'payouts'>;
  reason?: string;
  externalRef?: string;
}

export interface PostTransactionResult {
  transactionId: Id<'ledgerTransactions'>;
  /** True when the idempotency key was already used and nothing was written. */
  replayed: boolean;
}

function sameEntries(stored: Doc<'ledgerEntries'>[], wanted: LedgerEntryInput[]): boolean {
  if (stored.length !== wanted.length) return false;
  const byKey = new Map(stored.map((entry) => [entry.accountKey, entry.amountCents]));
  return wanted.every((entry) => byKey.get(entry.accountKey) === entry.amountCents);
}

/**
 * The only way money moves (CLAUDE.md, rules). Call it from the mutation that makes the business
 * change, so both happen or neither does. It:
 * - requires at least two entries of non-zero whole cents on known, distinct accounts that sum to 0;
 * - returns the first transaction, untouched, when the idempotency key was used before with the
 *   same content (and refuses a different content under the same key);
 * - refuses to take any account below zero, except `clearing:*` and `platform:promo`;
 * - updates the cached account balances in the same mutation.
 */
export async function postTransaction(
  ctx: MutationCtx,
  input: PostTransactionInput,
): Promise<PostTransactionResult> {
  const { type, idempotencyKey, entries } = input;

  if (!LEDGER_TRANSACTION_TYPES.includes(type)) throw ledgerError('INVALID_TRANSACTION', 'type');
  if (idempotencyKey.trim() === '') throw ledgerError('INVALID_TRANSACTION', 'idempotencyKey');
  if (entries.length < 2) throw ledgerError('INVALID_TRANSACTION', 'at least two entries');

  const seen = new Set<string>();
  let sum = 0;
  for (const entry of entries) {
    if (!Number.isSafeInteger(entry.amountCents) || entry.amountCents === 0) {
      throw ledgerError('INVALID_TRANSACTION', `amount for ${entry.accountKey}`);
    }
    if (!parseAccountKey(entry.accountKey)) {
      throw ledgerError('INVALID_TRANSACTION', `account ${entry.accountKey}`);
    }
    if (seen.has(entry.accountKey)) {
      throw ledgerError('INVALID_TRANSACTION', `duplicate account ${entry.accountKey}`);
    }
    seen.add(entry.accountKey);
    sum += entry.amountCents;
  }
  if (sum !== 0) throw ledgerError('NOT_ZERO_SUM', String(sum));

  const existing = await ctx.db
    .query('ledgerTransactions')
    .withIndex('by_idempotencyKey', (q) => q.eq('idempotencyKey', idempotencyKey))
    .unique();
  if (existing) {
    const stored = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_transaction', (q) => q.eq('transactionId', existing._id))
      .collect();
    if (existing.type !== type || !sameEntries(stored, entries)) {
      throw ledgerError('IDEMPOTENCY_CONFLICT', idempotencyKey);
    }
    return { transactionId: existing._id, replayed: true };
  }

  const now = Date.now();

  // Check every balance before writing anything.
  const accounts = new Map<string, Doc<'ledgerAccounts'> | null>();
  for (const entry of entries) {
    const account = await ctx.db
      .query('ledgerAccounts')
      .withIndex('by_key', (q) => q.eq('key', entry.accountKey))
      .unique();
    accounts.set(entry.accountKey, account);
    const parsed = parseAccountKey(entry.accountKey)!;
    const next = (account?.balanceCents ?? 0) + entry.amountCents;
    if (next < 0 && !mayGoNegative(parsed.kind)) {
      const wallet = parsed.kind === 'student_wallet' || parsed.kind === 'teacher_wallet';
      throw ledgerError(wallet ? 'INSUFFICIENT_FUNDS' : 'NEGATIVE_BALANCE', entry.accountKey);
    }
  }

  const transactionId = await ctx.db.insert('ledgerTransactions', {
    type,
    idempotencyKey,
    actorId: input.actorId,
    lessonId: input.lessonId,
    packageId: input.packageId,
    payoutId: input.payoutId,
    reason: input.reason,
    externalRef: input.externalRef,
    createdAt: now,
  });

  for (const entry of entries) {
    await ctx.db.insert('ledgerEntries', {
      transactionId,
      accountKey: entry.accountKey,
      amountCents: entry.amountCents,
      createdAt: now,
    });
    const account = accounts.get(entry.accountKey) ?? null;
    if (account) {
      await ctx.db.patch(account._id, {
        balanceCents: account.balanceCents + entry.amountCents,
        updatedAt: now,
      });
    } else {
      const parsed = parseAccountKey(entry.accountKey)!;
      await ctx.db.insert('ledgerAccounts', {
        key: entry.accountKey,
        ownerId: parsed.ownerId as Id<'users'> | undefined,
        kind: parsed.kind,
        balanceCents: entry.amountCents,
        updatedAt: now,
      });
    }
  }

  return { transactionId, replayed: false };
}

/** The cached balance of an account (0 when it has never been used). */
export async function getBalanceCents(ctx: QueryCtx, accountKey: string): Promise<number> {
  const account = await ctx.db
    .query('ledgerAccounts')
    .withIndex('by_key', (q) => q.eq('key', accountKey))
    .unique();
  return account?.balanceCents ?? 0;
}

export interface LedgerIntegrityReport {
  transactions: number;
  accounts: number;
  /** Transactions whose entries do not sum to zero. */
  unbalancedTransactions: string[];
  /** Accounts whose cached balance differs from the sum of their entries. */
  wrongBalances: { key: string; cached: number; actual: number }[];
  /** Accounts that are negative although they may not be. */
  illegalNegatives: string[];
  /** Total of all account balances; zero when the books balance. */
  totalCents: number;
}

/** Re-adds everything and compares it with the cached balances. Scans whole tables: for tests and ops. */
export async function checkLedgerIntegrity(ctx: QueryCtx): Promise<LedgerIntegrityReport> {
  const transactions = await ctx.db.query('ledgerTransactions').collect();
  const entries = await ctx.db.query('ledgerEntries').collect();
  const accounts = await ctx.db.query('ledgerAccounts').collect();

  const perTransaction = new Map<string, number>();
  const perAccount = new Map<string, number>();
  for (const entry of entries) {
    perTransaction.set(
      entry.transactionId,
      (perTransaction.get(entry.transactionId) ?? 0) + entry.amountCents,
    );
    perAccount.set(entry.accountKey, (perAccount.get(entry.accountKey) ?? 0) + entry.amountCents);
  }

  const unbalancedTransactions = transactions
    .filter((tx) => (perTransaction.get(tx._id) ?? 0) !== 0)
    .map((tx) => tx.idempotencyKey);
  const wrongBalances = accounts
    .filter((account) => (perAccount.get(account.key) ?? 0) !== account.balanceCents)
    .map((account) => ({
      key: account.key,
      cached: account.balanceCents,
      actual: perAccount.get(account.key) ?? 0,
    }));
  const illegalNegatives = accounts
    .filter((account) => account.balanceCents < 0 && !mayGoNegative(account.kind))
    .map((account) => account.key);

  return {
    transactions: transactions.length,
    accounts: accounts.length,
    unbalancedTransactions,
    wrongBalances,
    illegalNegatives,
    totalCents: accounts.reduce((total, account) => total + account.balanceCents, 0),
  };
}
