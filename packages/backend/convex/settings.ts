import { ConvexError, v } from 'convex/values';
import { DEFAULT_POLICY, checkPolicy, resolvePolicy } from '@videdoo/shared';
import { internalMutation, mutation, query } from './_generated/server';
import { requireRole, requireUser } from './lib/auth';
import { getPolicy } from './lib/policy';
import { settingsValuesValidator } from './lib/validators';

/** The policy numbers in force (admin overrides over the defaults). Needs a signed-in account. */
export const get = query({
  args: {},
  handler: async (ctx) => {
    await requireUser(ctx);
    return await getPolicy(ctx);
  },
});

/**
 * Replaces the overrides. Internal (tests and `convex run`); the admin settings editor calls
 * `save`, which checks the values first.
 */
export const setOverrides = internalMutation({
  args: { values: settingsValuesValidator, updatedBy: v.optional(v.id('users')) },
  handler: async (ctx, { values, updatedBy }) => {
    const existing = await ctx.db
      .query('settings')
      .withIndex('by_key', (q) => q.eq('key', 'global'))
      .unique();
    const doc = { key: 'global' as const, values, updatedAt: Date.now(), updatedBy };
    if (existing) await ctx.db.replace(existing._id, doc);
    else await ctx.db.insert('settings', doc);
  },
});

/** What the settings editor shows: the defaults, the overrides and what is in force now. */
export const adminView = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, 'admin');
    const doc = await ctx.db
      .query('settings')
      .withIndex('by_key', (q) => q.eq('key', 'global'))
      .unique();
    return {
      defaults: DEFAULT_POLICY,
      policy: resolvePolicy(doc?.values),
      overriddenGroups: Object.keys(doc?.values ?? {}),
      updatedAt: doc?.updatedAt ?? null,
    };
  },
});

/**
 * Saves the overrides from the admin's editor (only the groups that differ from the defaults),
 * after checking that the whole resulting policy makes sense. Writes the audit log with what changed.
 */
export const save = mutation({
  args: { values: settingsValuesValidator },
  handler: async (ctx, { values }) => {
    const admin = await requireRole(ctx, 'admin');
    const problems = checkPolicy(resolvePolicy(values));
    if (problems.length > 0) {
      throw new ConvexError({
        code: 'INVALID_SETTINGS',
        problems: problems.map((problem) => ({ path: problem.path, reason: problem.reason })),
      });
    }
    const existing = await ctx.db
      .query('settings')
      .withIndex('by_key', (q) => q.eq('key', 'global'))
      .unique();
    const before = Object.keys(existing?.values ?? {});
    const doc = { key: 'global' as const, values, updatedAt: Date.now(), updatedBy: admin._id };
    if (existing) await ctx.db.replace(existing._id, doc);
    else await ctx.db.insert('settings', doc);
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: 'settings.save',
      target: 'settings:global',
      data: { before, after: Object.keys(values) },
      createdAt: Date.now(),
    });
  },
});
