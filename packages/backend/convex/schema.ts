import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import {
  displayCurrencyValidator,
  learningEntryValidator,
  ledgerAccountKindValidator,
  ledgerTransactionTypeValidator,
  roleValidator,
  settingsValuesValidator,
  themeValidator,
  uiLanguageValidator,
  userStatusValidator,
} from './lib/validators';

// Tables are added milestone by milestone; see docs/plan/02-data-model.md.
export default defineSchema({
  users: defineTable({
    clerkId: v.string(),
    email: v.string(),
    displayName: v.string(),
    avatarKey: v.optional(v.string()),
    /** Web theme choice, saved on the account once signed in (decision U1). */
    theme: v.optional(themeValidator),
    roles: v.array(roleValidator),
    uiLanguage: uiLanguageValidator,
    /** IANA zone, e.g. "Europe/Istanbul". */
    timeZone: v.string(),
    displayCurrency: displayCurrencyValidator,
    /** The sign-up checkbox: adults only (decision 3). */
    birthDateConfirmed18: v.boolean(),
    /** Learning profile (decision G4); shown to the student's teachers. */
    learning: v.array(learningEntryValidator),
    /** Random secret for the private calendar feed URL (decision G3). */
    calendarFeedToken: v.string(),
    status: userStatusValidator,
    createdAt: v.number(),
  })
    .index('by_clerkId', ['clerkId'])
    .index('by_email', ['email'])
    .index('by_calendarFeedToken', ['calendarFeedToken']),

  /** Single document with key "global": admin overrides of the policy numbers (plan/02). */
  settings: defineTable({
    key: v.literal('global'),
    values: settingsValuesValidator,
    updatedAt: v.number(),
    updatedBy: v.optional(v.id('users')),
  }).index('by_key', ['key']),

  // Ledger (plan/04). Balances are cached here and changed only by lib/ledger.ts postTransaction.
  // lessonId, packageId and payoutId are added with their own tables in later milestones.
  ledgerAccounts: defineTable({
    /** e.g. `student:<userId>:wallet`; see accountKeys in packages/shared. */
    key: v.string(),
    ownerId: v.optional(v.id('users')),
    kind: ledgerAccountKindValidator,
    balanceCents: v.number(),
    updatedAt: v.number(),
  })
    .index('by_key', ['key'])
    .index('by_owner', ['ownerId']),

  ledgerTransactions: defineTable({
    type: ledgerTransactionTypeValidator,
    /** Unique: posting the same key again returns the first transaction. */
    idempotencyKey: v.string(),
    actorId: v.optional(v.id('users')),
    reason: v.optional(v.string()),
    /** Id at the outside provider (later payments and payouts). */
    externalRef: v.optional(v.string()),
    createdAt: v.number(),
  }).index('by_idempotencyKey', ['idempotencyKey']),

  ledgerEntries: defineTable({
    transactionId: v.id('ledgerTransactions'),
    accountKey: v.string(),
    /** Positive adds to the account, negative takes from it. The entries of a transaction sum to 0. */
    amountCents: v.number(),
    createdAt: v.number(),
  })
    .index('by_account_createdAt', ['accountKey', 'createdAt'])
    .index('by_transaction', ['transactionId']),
});
