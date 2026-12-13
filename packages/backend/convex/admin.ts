import { v } from 'convex/values';
import { query } from './_generated/server';
import { requireRole } from './lib/auth';

/** Proves the server-side admin check end to end. */
export const access = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'admin');
    return { ok: true as const, displayName: user.displayName };
  },
});

/** The audit log, newest first: who did what to what. */
export const audit = query({
  args: { action: v.optional(v.string()) },
  handler: async (ctx, { action }) => {
    await requireRole(ctx, 'admin');
    const rows = await ctx.db.query('auditLog').withIndex('by_createdAt').order('desc').take(300);
    const names = new Map<string, string>();
    const out = [];
    for (const row of rows) {
      if (action && !row.action.startsWith(action)) continue;
      if (!names.has(row.actorId)) {
        names.set(row.actorId, (await ctx.db.get(row.actorId))?.displayName ?? '');
      }
      out.push({
        id: row._id,
        action: row.action,
        target: row.target,
        actorName: names.get(row.actorId) ?? '',
        createdAt: row.createdAt,
        data: row.data ?? null,
      });
      if (out.length >= 100) break;
    }
    return out;
  },
});
