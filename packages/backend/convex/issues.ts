import { v } from 'convex/values';
import {
  DAY_MS,
  PARTIAL_REFUND_PCT,
  stripContactDetails,
  type IssueProposal,
} from '@videdoo/shared';
import { internalMutation, mutation, query, type QueryCtx } from './_generated/server';
import type { Doc, Id } from './_generated/dataModel';
import { requireRole, requireUser } from './lib/auth';
import { attendanceOf } from './lib/callOps';
import { applyResolution, notifyResolved, type Resolution } from './lib/issueOps';
import { lessonError } from './lib/lessonOps';
import { notify } from './lib/notify';
import { getPolicy } from './lib/policy';
import { issueProposalValidator, issueReasonValidator } from './lib/validators';

const MAX_NOTE = 500;
const MIN_RESCHEDULE_AHEAD_MS = 60 * 60_000;

type Side = 'student' | 'teacher';

function sideOf(lesson: Doc<'lessons'>, userId: Id<'users'>): Side {
  if (lesson.studentId === userId) return 'student';
  if (lesson.teacherId === userId) return 'teacher';
  throw lessonError('FORBIDDEN');
}

/** The proposal's parameters, checked: a share for a partial refund, a future time for a reschedule. */
function checkProposal(args: {
  proposal: IssueProposal;
  partialPct?: number;
  rescheduleStartsAt?: number;
}): Resolution {
  if (args.proposal === 'partial_refund') {
    const pct = args.partialPct;
    if (
      pct === undefined ||
      !Number.isInteger(pct) ||
      pct < PARTIAL_REFUND_PCT.min ||
      pct > PARTIAL_REFUND_PCT.max
    ) {
      throw lessonError('INVALID_ISSUE');
    }
    return { proposal: 'partial_refund', partialPct: pct };
  }
  if (args.proposal === 'reschedule') {
    const at = args.rescheduleStartsAt;
    if (at === undefined || !Number.isFinite(at) || at < Date.now() + MIN_RESCHEDULE_AHEAD_MS) {
      throw lessonError('INVALID_ISSUE');
    }
    return { proposal: 'reschedule', rescheduleStartsAt: at };
  }
  return { proposal: args.proposal };
}

function cleanNote(note: string | undefined): string {
  return stripContactDetails((note ?? '').trim().slice(0, MAX_NOTE)).text;
}

const proposalArgs = {
  proposal: issueProposalValidator,
  partialPct: v.optional(v.number()),
  rescheduleStartsAt: v.optional(v.number()),
  note: v.optional(v.string()),
};

/**
 * Either person opens a problem with a lesson before it confirms (plan/03 "Issues (disputes)").
 * The lesson moves to `in_issue`, so auto-confirm stops, and the other side has three days to
 * accept or answer with another proposal.
 */
export const open = mutation({
  args: { lessonId: v.id('lessons'), reason: issueReasonValidator, ...proposalArgs },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const lesson = await ctx.db.get(args.lessonId);
    if (!lesson) throw lessonError('NOT_FOUND');
    const side = sideOf(lesson, user._id);
    if (lesson.status !== 'awaiting_confirmation') throw lessonError('WRONG_STATUS');
    const resolution = checkProposal(args);
    const policy = (await getPolicy(ctx)).completion;
    const now = Date.now();

    const issueId = await ctx.db.insert('issues', {
      lessonId: lesson._id,
      openedBy: user._id,
      reason: args.reason,
      proposal: resolution.proposal,
      proposedBy: side,
      ...(resolution.partialPct === undefined ? {} : { partialPct: resolution.partialPct }),
      ...(resolution.rescheduleStartsAt === undefined
        ? {}
        : { rescheduleStartsAt: resolution.rescheduleStartsAt }),
      note: cleanNote(args.note),
      status: 'open',
      respondBy: now + policy.issueResponseDays * DAY_MS,
      history: [],
      createdAt: now,
    });
    await ctx.db.patch(lesson._id, { status: 'in_issue', revision: (lesson.revision ?? 0) + 1 });
    await notify(
      ctx,
      side === 'student' ? lesson.teacherId : lesson.studentId,
      'issue_opened',
      { lessonId: lesson._id },
      { name: user.displayName, startsAt: lesson.startsAt },
    );
    return issueId;
  },
});

/**
 * The side that did not make the current proposal answers it: accepts (the proposal is applied
 * and the lesson is settled) or counters with another one (three more days).
 */
export const respond = mutation({
  args: {
    issueId: v.id('issues'),
    action: v.union(v.literal('accept'), v.literal('counter')),
    proposal: v.optional(issueProposalValidator),
    partialPct: v.optional(v.number()),
    rescheduleStartsAt: v.optional(v.number()),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const user = await requireUser(ctx);
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw lessonError('NOT_FOUND');
    const lesson = await ctx.db.get(issue.lessonId);
    if (!lesson) throw lessonError('NOT_FOUND');
    const side = sideOf(lesson, user._id);
    if (issue.status !== 'open' && issue.status !== 'countered') throw lessonError('WRONG_STATUS');
    if (issue.proposedBy === side) throw lessonError('FORBIDDEN');
    const now = Date.now();

    if (args.action === 'accept') {
      const resolution: Resolution = {
        proposal: issue.proposal,
        partialPct: issue.partialPct,
        rescheduleStartsAt: issue.rescheduleStartsAt,
      };
      await applyResolution(ctx, lesson, issue, resolution, user._id);
      await ctx.db.patch(issue._id, {
        status: 'resolved',
        resolution: { ...resolution, by: 'agreement', at: now },
      });
      await notifyResolved(ctx, lesson, user._id);
      return;
    }

    if (!args.proposal) throw lessonError('INVALID_ISSUE');
    const next = checkProposal({ ...args, proposal: args.proposal });
    const policy = (await getPolicy(ctx)).completion;
    await ctx.db.patch(issue._id, {
      history: [
        ...issue.history,
        {
          by: issue.proposedBy,
          proposal: issue.proposal,
          partialPct: issue.partialPct,
          rescheduleStartsAt: issue.rescheduleStartsAt,
          note: issue.note,
          at: now,
        },
      ],
      proposal: next.proposal,
      proposedBy: side,
      partialPct: next.partialPct,
      rescheduleStartsAt: next.rescheduleStartsAt,
      note: cleanNote(args.note),
      status: 'countered',
      respondBy: now + policy.issueResponseDays * DAY_MS,
    });
    await notify(
      ctx,
      issue.proposedBy === 'student' ? lesson.studentId : lesson.teacherId,
      'issue_updated',
      { lessonId: lesson._id },
      { name: user.displayName, startsAt: lesson.startsAt },
    );
  },
});

/** After a counter-proposal either person can ask an admin to decide instead of waiting. */
export const escalate = mutation({
  args: { issueId: v.id('issues') },
  handler: async (ctx, { issueId }) => {
    const user = await requireUser(ctx);
    const issue = await ctx.db.get(issueId);
    if (!issue) throw lessonError('NOT_FOUND');
    const lesson = await ctx.db.get(issue.lessonId);
    if (!lesson) throw lessonError('NOT_FOUND');
    sideOf(lesson, user._id);
    if (issue.status !== 'countered') throw lessonError('WRONG_STATUS');
    await ctx.db.patch(issueId, { status: 'escalated' });
  },
});

/** Hourly: an issue nobody answered in three days goes to an admin. */
export const escalateDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let escalated = 0;
    for (const status of ['open', 'countered'] as const) {
      const due = await ctx.db
        .query('issues')
        .withIndex('by_status_respondBy', (q) => q.eq('status', status).lte('respondBy', now))
        .take(100);
      for (const issue of due) {
        await ctx.db.patch(issue._id, { status: 'escalated' });
        escalated += 1;
      }
    }
    return escalated;
  },
});

function view(issue: Doc<'issues'>, side: Side | 'admin') {
  return {
    id: issue._id,
    lessonId: issue.lessonId,
    reason: issue.reason,
    proposal: issue.proposal,
    proposedBy: issue.proposedBy,
    partialPct: issue.partialPct ?? null,
    rescheduleStartsAt: issue.rescheduleStartsAt ?? null,
    note: issue.note,
    status: issue.status,
    respondBy: issue.respondBy,
    history: issue.history,
    resolution: issue.resolution ?? null,
    createdAt: issue.createdAt,
    /** The signed-in person can accept or counter the current proposal. */
    canRespond:
      side !== 'admin' &&
      (issue.status === 'open' || issue.status === 'countered') &&
      issue.proposedBy !== side,
    canEscalate: side !== 'admin' && issue.status === 'countered',
  };
}

async function issueOfLesson(ctx: QueryCtx, lessonId: Id<'lessons'>) {
  return await ctx.db
    .query('issues')
    .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
    .order('desc')
    .first();
}

/** The issue of a lesson, for the two people (null when there is none). */
export const forLesson = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const lesson = await ctx.db.get(lessonId);
    if (!lesson) throw lessonError('NOT_FOUND');
    const side = sideOf(lesson, user._id);
    const issue = await issueOfLesson(ctx, lessonId);
    return issue ? view(issue, side) : null;
  },
});

// --- Admin ---

/** Escalated issues first (oldest first), then the rest, with what an admin needs to decide. */
export const adminList = query({
  args: {
    status: v.optional(v.union(v.literal('escalated'), v.literal('open'), v.literal('resolved'))),
  },
  handler: async (ctx, { status }) => {
    await requireRole(ctx, 'admin');
    const wanted = status ?? 'escalated';
    const rows =
      wanted === 'resolved' || wanted === 'open'
        ? await ctx.db
            .query('issues')
            .withIndex('by_status_respondBy', (q) => q.eq('status', wanted))
            .take(100)
        : await ctx.db
            .query('issues')
            .withIndex('by_status_respondBy', (q) => q.eq('status', 'escalated'))
            .take(100);
    return await Promise.all(
      rows.map(async (issue) => {
        const lesson = (await ctx.db.get(issue.lessonId))!;
        const [teacher, student, recording, chat] = await Promise.all([
          ctx.db.get(lesson.teacherId),
          ctx.db.get(lesson.studentId),
          ctx.db
            .query('recordings')
            .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
            .unique(),
          ctx.db
            .query('lessonChat')
            .withIndex('by_lesson_at', (q) => q.eq('lessonId', lesson._id))
            .take(200),
        ]);
        const attendance = await attendanceOf(ctx, lesson);
        return {
          ...view(issue, 'admin'),
          teacherId: lesson.teacherId,
          teacherName: teacher?.displayName ?? '',
          studentName: student?.displayName ?? '',
          openedBy:
            issue.openedBy === lesson.teacherId ? ('teacher' as const) : ('student' as const),
          lesson: {
            startsAt: lesson.startsAt,
            endsAt: lesson.endsAt,
            durationMin: lesson.durationMin,
            priceCents: lesson.priceCents,
            verified: lesson.verified ?? null,
            status: lesson.status,
          },
          attendance: {
            teacherMs: attendance.teacher.connectedMs,
            studentMs: attendance.student.connectedMs,
            bothMs: attendance.bothConnectedMs,
            teacherJoined: attendance.teacher.joinedAt !== undefined,
            studentJoined: attendance.student.joinedAt !== undefined,
          },
          recording: recording ? { status: recording.status, late: recording.late } : null,
          chatMessages: chat.length,
        };
      }),
    );
  },
});

/** The admin's decision on an escalated issue. It is final (plan/03). */
export const decide = mutation({
  args: { issueId: v.id('issues'), ...proposalArgs },
  handler: async (ctx, args) => {
    const admin = await requireRole(ctx, 'admin');
    const issue = await ctx.db.get(args.issueId);
    if (!issue) throw lessonError('NOT_FOUND');
    if (issue.status !== 'escalated') throw lessonError('WRONG_STATUS');
    const lesson = await ctx.db.get(issue.lessonId);
    if (!lesson) throw lessonError('NOT_FOUND');
    const resolution = checkProposal(args);
    await applyResolution(ctx, lesson, issue, resolution, admin._id);
    const note = cleanNote(args.note);
    await ctx.db.patch(issue._id, {
      status: 'resolved',
      resolution: {
        ...resolution,
        by: 'admin',
        decidedBy: admin._id,
        ...(note ? { note } : {}),
        at: Date.now(),
      },
    });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: 'issue.decide',
      target: `issues:${issue._id}`,
      data: { proposal: resolution.proposal, partialPct: resolution.partialPct ?? null },
      createdAt: Date.now(),
    });
    await notifyResolved(ctx, lesson, undefined);
  },
});
