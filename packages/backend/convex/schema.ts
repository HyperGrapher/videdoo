import { defineSchema, defineTable } from 'convex/server';
import { v } from 'convex/values';
import {
  displayCurrencyValidator,
  learningEntryValidator,
  roleValidator,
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
});
