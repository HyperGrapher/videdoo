import { v } from 'convex/values';
import { internalMutation } from './_generated/server';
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

export const deleteUser = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    await ctx.db.delete(user._id);
    return true;
  },
});
