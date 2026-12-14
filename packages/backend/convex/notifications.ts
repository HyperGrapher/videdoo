import type { Doc } from './_generated/dataModel';
import { v } from 'convex/values';
import { mutation, query } from './_generated/server';
import type { QueryCtx } from './_generated/server';
import { requireUser } from './lib/auth';

/** The signed-in user's latest notifications, for the bell and the home card. */
export const list = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query('notifications')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id))
      .order('desc')
      .take(30);
    return await Promise.all(
      rows.map(async (row) => ({ ...row, href: await hrefFor(ctx, user, row) })),
    );
  },
});

/** Where a notification leads, for the side of the lesson or conversation the person is on. */
async function hrefFor(
  ctx: QueryCtx,
  user: Doc<'users'>,
  row: Doc<'notifications'>,
): Promise<string> {
  if (row.conversationId) {
    const conversation = await ctx.db.get(row.conversationId);
    const area = conversation && conversation.teacherId === user._id ? 'teach' : 'app';
    return `/${area}/messages?c=${row.conversationId}`;
  }
  if (row.lessonId) {
    const lesson = await ctx.db.get(row.lessonId);
    if (lesson && lesson.teacherId === user._id) {
      return row.kind === 'lesson_requested' ? '/teach/requests' : '/teach/lessons';
    }
    return '/app/lessons';
  }
  return '/app';
}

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

/** Marks one of the person's own notifications read; any other id is ignored. */
export const markRead = mutation({
  args: { id: v.id('notifications') },
  handler: async (ctx, { id }) => {
    const user = await requireUser(ctx);
    const row = await ctx.db.get(id);
    if (!row || row.userId !== user._id || row.readAt !== undefined) return;
    await ctx.db.patch(id, { readAt: Date.now() });
  },
});

/** How many are unread, for the badge on the bell (counts up to 30). */
export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query('notifications')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id))
      .order('desc')
      .take(30);
    return rows.filter((row) => row.readAt === undefined).length;
  },
});
