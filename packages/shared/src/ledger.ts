/**
 * Ledger vocabulary shared by the backend and the web app: transaction types and account keys
 * (plan/04, "Accounts" and "Transactions").
 */

export const LEDGER_TRANSACTION_TYPES = [
  'topup',
  'escrow_hold',
  'escrow_release',
  'holdback_release',
  'holdback_penalty',
  'escrow_refund',
  'package_purchase',
  'package_book',
  'package_expire',
  'issue_split',
  'payout_request',
  'payout_paid',
  'payout_reject',
  'admin_adjust',
] as const;
export type LedgerTransactionType = (typeof LEDGER_TRANSACTION_TYPES)[number];

export const LEDGER_ACCOUNT_KINDS = [
  'student_wallet',
  'teacher_wallet',
  'package',
  'escrow',
  'holdback',
  'payout',
  'platform_revenue',
  'platform_promo',
  'clearing',
] as const;
export type LedgerAccountKind = (typeof LEDGER_ACCOUNT_KINDS)[number];

export const accountKeys = {
  studentWallet: (userId: string) => `student:${userId}:wallet`,
  teacherWallet: (userId: string) => `teacher:${userId}:wallet`,
  package: (packageId: string) => `package:${packageId}`,
  escrow: (lessonId: string) => `escrow:${lessonId}`,
  holdback: (lessonId: string) => `holdback:${lessonId}`,
  payout: (payoutId: string) => `payout:${payoutId}`,
  platformRevenue: 'platform:revenue',
  platformPromo: 'platform:promo',
  /** The outside world in v1; later `clearing:<provider>`. */
  clearingSimulated: 'clearing:simulated',
} as const;

export interface ParsedAccountKey {
  kind: LedgerAccountKind;
  /** The user a wallet belongs to. */
  ownerId?: string;
  /** The lesson, package or payout an account belongs to. */
  refId?: string;
}

const ID = '([A-Za-z0-9_-]+)';
const PATTERNS: [RegExp, (m: RegExpMatchArray) => ParsedAccountKey][] = [
  [new RegExp(`^student:${ID}:wallet$`), (m) => ({ kind: 'student_wallet', ownerId: m[1]! })],
  [new RegExp(`^teacher:${ID}:wallet$`), (m) => ({ kind: 'teacher_wallet', ownerId: m[1]! })],
  [new RegExp(`^package:${ID}$`), (m) => ({ kind: 'package', refId: m[1]! })],
  [new RegExp(`^escrow:${ID}$`), (m) => ({ kind: 'escrow', refId: m[1]! })],
  [new RegExp(`^holdback:${ID}$`), (m) => ({ kind: 'holdback', refId: m[1]! })],
  [new RegExp(`^payout:${ID}$`), (m) => ({ kind: 'payout', refId: m[1]! })],
  [/^platform:revenue$/, () => ({ kind: 'platform_revenue' })],
  [/^platform:promo$/, () => ({ kind: 'platform_promo' })],
  [/^clearing:[a-z][a-z0-9_-]*$/, () => ({ kind: 'clearing' })],
];

/** The kind and owner of an account key, or null when the key is not one of ours. */
export function parseAccountKey(key: string): ParsedAccountKey | null {
  for (const [pattern, build] of PATTERNS) {
    const match = key.match(pattern);
    if (match) return build(match);
  }
  return null;
}

/**
 * Only the outside world (`clearing:*`) and the goodwill pool (`platform:promo`, which creates
 * credits out of nothing) may hold a negative balance. Every other account must stay at zero or more.
 */
export function mayGoNegative(kind: LedgerAccountKind): boolean {
  return kind === 'clearing' || kind === 'platform_promo';
}
