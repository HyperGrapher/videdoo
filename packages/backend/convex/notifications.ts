import { mutation, query } from './_generated/server';
import { requireUser } from './lib/auth';

/** The signed-in user's latest notifications. The bell and e-mail come with M5. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return await ctx.db
      .query('notifications')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id))
      .order('desc')
      .take(30);
  },
});

export const markAllRead = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query('notifications')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id))
      .order('desc')
      .take(100);
    const now = Date.now();
    for (const row of rows)
      if (row.readAt === undefined) await ctx.db.patch(row._id, { readAt: now });
  },
});
