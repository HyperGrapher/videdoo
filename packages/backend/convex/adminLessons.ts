import { v } from 'convex/values';
import { accountKeys } from '@videdoo/shared';
import type { Doc } from './_generated/dataModel';
import { query } from './_generated/server';
import { requireRole } from './lib/auth';
import { attendanceOf } from './lib/callOps';
import { getBalanceCents } from './lib/ledger';
import { lessonStatusValidator } from './lib/validators';

const LIST_LIMIT = 100;
const SCAN = 400;

/** Lessons for the admin's search: newest first, by status and/or a person's name or e-mail. */
export const search = query({
  args: { status: v.optional(lessonStatusValidator), text: v.optional(v.string()) },
  handler: async (ctx, { status, text }) => {
    await requireRole(ctx, 'admin');
    const needle = text?.trim().toLowerCase() ?? '';
    const names = new Map<string, Doc<'users'> | null>();
    const person = async (id: Doc<'lessons'>['teacherId']) => {
      if (!names.has(id)) names.set(id, await ctx.db.get(id));
      return names.get(id) ?? null;
    };
    const lessons = await ctx.db.query('lessons').order('desc').take(SCAN);
    const rows = [];
    for (const lesson of lessons) {
      if (status && lesson.status !== status) continue;
      const [teacher, student] = await Promise.all([
        person(lesson.teacherId),
        person(lesson.studentId),
      ]);
      if (needle) {
        const hay = [teacher?.displayName, teacher?.email, student?.displayName, student?.email]
          .join(' ')
          .toLowerCase();
        if (!hay.includes(needle) && lesson._id !== needle) continue;
      }
      rows.push({
        id: lesson._id,
        status: lesson.status,
        startsAt: lesson.startsAt,
        durationMin: lesson.durationMin,
        priceCents: lesson.priceCents,
        kind: lesson.kind,
        teacherName: teacher?.displayName ?? '',
        studentName: student?.displayName ?? '',
      });
      if (rows.length >= LIST_LIMIT) break;
    }
    return rows;
  },
});

/** Everything an admin needs about one lesson: attendance events, recording, chat, issue and money. */
export const detail = query({
  args: { lessonId: v.string() },
  handler: async (ctx, { lessonId: rawId }) => {
    await requireRole(ctx, 'admin');
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    const lesson = lessonId ? await ctx.db.get(lessonId) : null;
    if (!lessonId || !lesson) return null;
    const [teacher, student, attendance, events, recording, chat, issue, transactions] =
      await Promise.all([
        ctx.db.get(lesson.teacherId),
        ctx.db.get(lesson.studentId),
        attendanceOf(ctx, lesson),
        ctx.db
          .query('attendanceEvents')
          .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
          .take(200),
        ctx.db
          .query('recordings')
          .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
          .unique(),
        ctx.db
          .query('lessonChat')
          .withIndex('by_lesson_at', (q) => q.eq('lessonId', lessonId))
          .take(200),
        ctx.db
          .query('issues')
          .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
          .order('desc')
          .first(),
        ctx.db
          .query('ledgerTransactions')
          .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
          .collect(),
      ]);
    const money = [];
    for (const transaction of transactions) {
      const entries = await ctx.db
        .query('ledgerEntries')
        .withIndex('by_transaction', (q) => q.eq('transactionId', transaction._id))
        .collect();
      money.push({
        id: transaction._id,
        type: transaction.type,
        createdAt: transaction.createdAt,
        entries: entries.map((entry) => ({
          accountKey: entry.accountKey,
          amountCents: entry.amountCents,
        })),
      });
    }
    const userName = new Map<string, string>([
      [lesson.teacherId, teacher?.displayName ?? ''],
      [lesson.studentId, student?.displayName ?? ''],
    ]);
    return {
      id: lesson._id,
      status: lesson.status,
      kind: lesson.kind,
      language: lesson.language,
      startsAt: lesson.startsAt,
      endsAt: lesson.endsAt,
      endedAt: lesson.endedAt ?? null,
      durationMin: lesson.durationMin,
      priceCents: lesson.priceCents,
      commissionRateBp: lesson.commissionRateBp,
      verified: lesson.verified ?? null,
      completedBy: lesson.completedBy ?? null,
      teacherAbsent: lesson.teacherAbsent ?? false,
      cancelReason: lesson.cancelReason ?? null,
      teacherName: teacher?.displayName ?? '',
      studentName: student?.displayName ?? '',
      attendance: {
        teacherMs: attendance.teacher.connectedMs,
        studentMs: attendance.student.connectedMs,
        bothMs: attendance.bothConnectedMs,
      },
      events: events.map((event) => ({
        type: event.type,
        at: event.at,
        who: userName.get(event.userId) ?? '',
      })),
      recording: recording
        ? {
            status: recording.status,
            late: recording.late,
            dueAt: recording.dueAt,
            durationSec: recording.durationSec ?? null,
          }
        : null,
      chat: chat.map((message) => ({
        at: message.at,
        who: userName.get(message.authorId) ?? '',
        text: message.text,
      })),
      issueStatus: issue?.status ?? null,
      escrowCents: await getBalanceCents(ctx, accountKeys.escrow(lessonId)),
      holdbackCents: await getBalanceCents(ctx, accountKeys.holdback(lessonId)),
      money,
    };
  },
});
