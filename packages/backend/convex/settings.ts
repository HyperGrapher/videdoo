import { v } from 'convex/values';
import { internalMutation, query } from './_generated/server';
import { requireUser } from './lib/auth';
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
 * Replaces the overrides. Internal for now (tests and `convex run`); the admin settings editor in M14
 * will call the same write behind `requireRole(ctx, 'admin')`.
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
