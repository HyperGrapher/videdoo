import { v } from 'convex/values';
import type { Doc } from './_generated/dataModel';
import { mutation, query } from './_generated/server';
import { requireRole } from './lib/auth';
import { lessonError } from './lib/lessonOps';
import { isListed } from './lib/teachers';
import { reportStatusValidator, roleValidator } from './lib/validators';

const LIST_LIMIT = 100;
const SCAN = 500;
const MAX_REASON = 300;

/** People for the admin's search: by name or e-mail and/or role, newest first, with the teacher's visibility. */
export const search = query({
  args: { text: v.optional(v.string()), role: v.optional(roleValidator) },
  handler: async (ctx, { text, role }) => {
    await requireRole(ctx, 'admin');
    const needle = text?.trim().toLowerCase() ?? '';
    const users = await ctx.db.query('users').order('desc').take(SCAN);
    const rows = [];
    for (const user of users) {
      if (role && !user.roles.includes(role)) continue;
      if (
        needle &&
        !user.displayName.toLowerCase().includes(needle) &&
        !user.email.toLowerCase().includes(needle) &&
        user._id !== needle
      ) {
        continue;
      }
      const profile = user.roles.includes('teacher')
        ? await ctx.db
            .query('teacherProfiles')
            .withIndex('by_user', (q) => q.eq('userId', user._id))
            .unique()
        : null;
      rows.push({
        id: user._id,
        displayName: user.displayName,
        email: user.email,
        roles: user.roles,
        status: user.status,
        createdAt: user._creationTime,
        teacher: profile
          ? {
              visible: profile.visible,
              hiddenByReliability: profile.hiddenByReliability === true,
              listed: profile.listed,
            }
          : null,
      });
      if (rows.length >= LIST_LIMIT) break;
    }
    return rows;
  },
});

function reasonOf(reason: string): string {
  const text = reason.trim();
  if (text.length === 0 || text.length > MAX_REASON) throw lessonError('REASON_REQUIRED');
  return text;
}

/** Suspends a person (they cannot use the app) or lets them back in. Admins cannot be suspended here. */
export const setSuspended = mutation({
  args: { userId: v.id('users'), suspended: v.boolean(), reason: v.string() },
  handler: async (ctx, { userId, suspended, reason }) => {
    const admin = await requireRole(ctx, 'admin');
    const user = await ctx.db.get(userId);
    if (!user) throw lessonError('NOT_FOUND');
    if (user.roles.includes('admin')) throw lessonError('FORBIDDEN');
    const text = reasonOf(reason);
    await ctx.db.patch(userId, { status: suspended ? 'suspended' : 'active' });
    // A suspended teacher is not listed, whatever their profile says.
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: suspended ? 'user.suspend' : 'user.unsuspend',
      target: `users:${userId}`,
      data: { reason: text, teacher: profile !== null },
      createdAt: Date.now(),
    });
  },
});

/** Hides a teacher from search by hand (or shows them again), separately from the reliability check. */
export const setTeacherVisible = mutation({
  args: { userId: v.id('users'), visible: v.boolean(), reason: v.string() },
  handler: async (ctx, { userId, visible, reason }) => {
    const admin = await requireRole(ctx, 'admin');
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', userId))
      .unique();
    if (!profile) throw lessonError('NOT_FOUND');
    const text = reasonOf(reason);
    await ctx.db.patch(profile._id, { visible, listed: isListed({ ...profile, visible }) });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: visible ? 'teacher.show' : 'teacher.hide',
      target: `teacherProfiles:${profile._id}`,
      data: { reason: text },
      createdAt: Date.now(),
    });
  },
});

/** Reports, oldest open first; for a message report the text is included. */
export const reports = query({
  args: { status: v.optional(reportStatusValidator) },
  handler: async (ctx, { status }) => {
    await requireRole(ctx, 'admin');
    const wanted = status ?? 'open';
    const rows = await ctx.db
      .query('reports')
      .withIndex('by_status', (q) => q.eq('status', wanted))
      .order(wanted === 'open' ? 'asc' : 'desc')
      .take(LIST_LIMIT);
    return await Promise.all(
      rows.map(async (report) => {
        const [reporter, target] = await Promise.all([
          ctx.db.get(report.reporterId),
          ctx.db.get(report.targetUserId),
        ]);
        let text: string | null = null;
        if (report.context === 'message') {
          const id = ctx.db.normalizeId('messages', report.contextId);
          const message = id ? await ctx.db.get(id) : null;
          text = message?.body ?? null;
        }
        return {
          id: report._id,
          context: report.context,
          note: report.note,
          status: report.status,
          createdAt: report.createdAt,
          reporterName: reporter?.displayName ?? '',
          targetId: report.targetUserId,
          targetName: target?.displayName ?? '',
          targetStatus: (target?.status ?? 'active') as Doc<'users'>['status'],
          text,
        };
      }),
    );
  },
});

/** Closes a report: acted on, or dismissed. */
export const resolveReport = mutation({
  args: {
    reportId: v.id('reports'),
    status: v.union(v.literal('actioned'), v.literal('dismissed')),
  },
  handler: async (ctx, { reportId, status }) => {
    const admin = await requireRole(ctx, 'admin');
    const report = await ctx.db.get(reportId);
    if (!report) throw lessonError('NOT_FOUND');
    if (report.status !== 'open') throw lessonError('WRONG_STATUS');
    const now = Date.now();
    await ctx.db.patch(reportId, { status, resolvedBy: admin._id, resolvedAt: now });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: `report.${status}`,
      target: `reports:${reportId}`,
      createdAt: now,
    });
  },
});
