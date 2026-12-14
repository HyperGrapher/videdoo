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

/** What needs an admin, as counts for the overview tiles (each capped, so it stays one cheap read). */
export const overview = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, 'admin');
    const CAP = 100;
    const [applications, payouts, issues, reports] = await Promise.all([
      ctx.db
        .query('teacherApplications')
        .withIndex('by_status', (q) => q.eq('status', 'submitted'))
        .take(CAP),
      ctx.db
        .query('payouts')
        .withIndex('by_status_requestedAt', (q) => q.eq('status', 'requested'))
        .take(CAP),
      ctx.db
        .query('issues')
        .withIndex('by_status_respondBy', (q) => q.eq('status', 'escalated'))
        .take(CAP),
      ctx.db
        .query('reports')
        .withIndex('by_status', (q) => q.eq('status', 'open'))
        .take(CAP),
    ]);
    return {
      applications: applications.length,
      payouts: payouts.length,
      issues: issues.length,
      reports: reports.length,
      /** Per count: true when it hit the cap, so its tile reads "100+" instead of the exact number. */
      capped: {
        applications: applications.length >= CAP,
        payouts: payouts.length >= CAP,
        issues: issues.length >= CAP,
        reports: reports.length >= CAP,
      },
    };
  },
});
