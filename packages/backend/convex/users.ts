import { ConvexError, v } from 'convex/values';
import {
  MAX_GOALS_LENGTH,
  MAX_LEARNING_ENTRIES,
  defaultCurrencyFor,
  isValidTimeZone,
  sanitizeDisplayName,
} from '@videdoo/shared';
import type { Doc } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { authError, getCurrentUser, requireUser } from './lib/auth';
import {
  displayCurrencyValidator,
  learningEntryValidator,
  themeValidator,
  uiLanguageValidator,
} from './lib/validators';

/** What the browser may see of a user row. The calendar feed token is not part of it. */
function toPublicUser(user: Doc<'users'>) {
  return {
    _id: user._id,
    email: user.email,
    displayName: user.displayName,
    avatarKey: user.avatarKey,
    theme: user.theme,
    roles: user.roles,
    uiLanguage: user.uiLanguage,
    timeZone: user.timeZone,
    displayCurrency: user.displayCurrency,
    birthDateConfirmed18: user.birthDateConfirmed18,
    learning: user.learning,
    emailNotifications: user.emailNotifications !== false,
    status: user.status,
    createdAt: user.createdAt,
  };
}

export function newFeedToken(): string {
  const bytes = new Uint8Array(32);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

function nameFromIdentity(identity: { name?: string; email?: string }): string {
  // The name is shown to other people and in e-mails from our domain: no links or addresses.
  const name = sanitizeDisplayName(identity.name ?? '');
  if (name) return name;
  return sanitizeDisplayName(identity.email?.split('@')[0] ?? '') || 'user';
}

/** The signed-in user, or null when signed out or not synced yet. */
export const me = query({
  args: {},
  handler: async (ctx) => {
    const user = await getCurrentUser(ctx);
    return user ? toPublicUser(user) : null;
  },
});

/**
 * Creates the user on first sign-in and refreshes the e-mail afterwards.
 * Roles are never taken from the client: new accounts are students, and teacher/admin roles
 * are granted elsewhere (admin by hand in the dashboard, teacher on application approval).
 */
export const syncMe = mutation({
  args: {
    uiLanguage: uiLanguageValidator,
    timeZone: v.string(),
    /** The 18+ checkbox from sign-up. Required before an account is created (decision 3). */
    confirmed18: v.boolean(),
  },
  handler: async (ctx, args) => {
    const identity = await ctx.auth.getUserIdentity();
    if (!identity) throw authError('UNAUTHENTICATED');

    const existing = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', identity.subject))
      .unique();

    if (existing) {
      const patch: Partial<Doc<'users'>> = {};
      if (identity.email && identity.email !== existing.email) patch.email = identity.email;
      if (args.confirmed18 && !existing.birthDateConfirmed18) patch.birthDateConfirmed18 = true;
      if (Object.keys(patch).length > 0) await ctx.db.patch(existing._id, patch);
      return toPublicUser({ ...existing, ...patch });
    }

    if (!args.confirmed18) throw new ConvexError({ code: 'ADULT_REQUIRED' });
    if (!identity.email) throw new ConvexError({ code: 'EMAIL_REQUIRED' });

    const doc = {
      clerkId: identity.subject,
      email: identity.email,
      displayName: nameFromIdentity(identity),
      roles: ['student' as const],
      uiLanguage: args.uiLanguage,
      timeZone: isValidTimeZone(args.timeZone) ? args.timeZone : 'UTC',
      displayCurrency: defaultCurrencyFor(args.uiLanguage),
      birthDateConfirmed18: true,
      learning: [],
      calendarFeedToken: newFeedToken(),
      status: 'active' as const,
      createdAt: Date.now(),
    };
    const id = await ctx.db.insert('users', doc);
    return toPublicUser({ ...doc, _id: id, _creationTime: doc.createdAt });
  },
});

/** Language, time zone, display currency and theme. Each field is optional; only given ones change. */
export const updateSettings = mutation({
  args: {
    uiLanguage: v.optional(uiLanguageValidator),
    timeZone: v.optional(v.string()),
    displayCurrency: v.optional(displayCurrencyValidator),
    theme: v.optional(themeValidator),
    emailNotifications: v.optional(v.boolean()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    if (args.timeZone !== undefined && !isValidTimeZone(args.timeZone)) {
      throw new ConvexError({ code: 'INVALID_TIME_ZONE' });
    }
    const patch: Partial<Doc<'users'>> = {};
    for (const key of [
      'uiLanguage',
      'timeZone',
      'displayCurrency',
      'theme',
      'emailNotifications',
    ] as const) {
      const value = args[key];
      if (value !== undefined && value !== user[key]) Object.assign(patch, { [key]: value });
    }
    if (Object.keys(patch).length > 0) await ctx.db.patch(user._id, patch);
  },
});

/** Replaces the learning profile (decision G4). An empty list is valid: the step can be skipped. */
export const setLearningProfile = mutation({
  args: { learning: v.array(learningEntryValidator) },
  handler: async (ctx, { learning }) => {
    const user = await requireUser(ctx);
    if (learning.length > MAX_LEARNING_ENTRIES)
      throw new ConvexError({ code: 'TOO_MANY_LANGUAGES' });
    if (new Set(learning.map((e) => e.language)).size !== learning.length) {
      throw new ConvexError({ code: 'DUPLICATE_LANGUAGE' });
    }
    const cleaned = learning.map((entry) => {
      const goals = entry.goals?.trim();
      if (goals && goals.length > MAX_GOALS_LENGTH)
        throw new ConvexError({ code: 'GOALS_TOO_LONG' });
      return { language: entry.language, level: entry.level, ...(goals ? { goals } : {}) };
    });
    await ctx.db.patch(user._id, { learning: cleaned });
  },
});
