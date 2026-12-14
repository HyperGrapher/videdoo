import { ProsemirrorSync } from '@convex-dev/prosemirror-sync';
import { v } from 'convex/values';
import {
  NOTEBOOK_ADD_ARG_MAX_CHARS,
  NOTEBOOK_SECTIONS,
  appendToNotebookSection,
  lessonDocId,
  notebookDocId,
  notebookTemplate,
  notesEditable,
  notesSchema,
  parseDocId,
  NOTES_EDIT_WINDOW_MS,
} from '@videdoo/shared';
import { components } from './_generated/api';
import type { DataModel, Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx, type QueryCtx } from './_generated/server';
import { requireUser } from './lib/auth';
import { lessonError } from './lib/lessonOps';

/** Shared lesson notes and the notebook of a teacher-student pair (decisions 9 and L2). */
const prosemirrorSync = new ProsemirrorSync(components.prosemirrorSync);

type Ctx = QueryCtx | MutationCtx;

/** Lessons that will not happen do not make a pair. */
const NO_PAIR_STATUSES = new Set([
  'requested',
  'declined',
  'expired',
  'cancelled_by_student',
  'cancelled_by_teacher',
]);

/** Whether the two have a lesson that was confirmed, whatever happened to it afterwards. */
async function pairHasLesson(ctx: Ctx, teacherId: Id<'users'>, studentId: Id<'users'>) {
  const found = await ctx.db
    .query('lessons')
    .withIndex('by_student_teacher', (q) => q.eq('studentId', studentId).eq('teacherId', teacherId))
    .filter((q) =>
      q.and(...[...NO_PAIR_STATUSES].map((status) => q.neq(q.field('status'), status))),
    )
    .first();
  return found !== null;
}

/** Who may open a document, and whether they may change it. Throws for anyone else. */
async function accessFor(ctx: Ctx, id: string): Promise<{ editable: boolean }> {
  const user = await requireUser(ctx);
  const ref = parseDocId(id);
  if (!ref) throw lessonError('NOT_FOUND');
  if (ref.kind === 'lesson') {
    const lessonId = ctx.db.normalizeId('lessons', ref.lessonId);
    const lesson = lessonId ? await ctx.db.get(lessonId) : null;
    if (!lesson) throw lessonError('NOT_FOUND');
    if (lesson.teacherId !== user._id && lesson.studentId !== user._id) {
      throw lessonError('FORBIDDEN');
    }
    return { editable: notesEditable(lesson, Date.now()) };
  }
  const teacherId = ctx.db.normalizeId('users', ref.teacherId);
  const studentId = ctx.db.normalizeId('users', ref.studentId);
  if (!teacherId || !studentId) throw lessonError('NOT_FOUND');
  if (user._id !== teacherId && user._id !== studentId) throw lessonError('FORBIDDEN');
  if (!(await pairHasLesson(ctx, teacherId, studentId))) throw lessonError('FORBIDDEN');
  return { editable: true };
}

// The functions the editor's sync hook calls. Reading is for the two people; writing also stops
// 24 hours after the lesson ends.
export const { getSnapshot, submitSnapshot, latestVersion, getSteps, submitSteps } =
  prosemirrorSync.syncApi<DataModel>({
    checkRead: async (ctx, id) => {
      await accessFor(ctx, id);
    },
    checkWrite: async (ctx, id) => {
      const { editable } = await accessFor(ctx, id);
      if (!editable) throw lessonError('NOTES_LOCKED');
    },
  });

async function participantLesson(ctx: Ctx, lessonId: Id<'lessons'>) {
  const user = await requireUser(ctx);
  const lesson = await ctx.db.get(lessonId);
  if (!lesson) throw lessonError('NOT_FOUND');
  if (lesson.teacherId !== user._id && lesson.studentId !== user._id) {
    throw lessonError('FORBIDDEN');
  }
  return { user, lesson };
}

/** One lesson's notes: the document id, whether they can be edited now, and until when. */
export const lessonNotes = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const { lesson } = await participantLesson(ctx, lessonId);
    const docId = lessonDocId(lessonId);
    return {
      docId,
      editable: notesEditable(lesson, Date.now()),
      lockedAt: lesson.endsAt + NOTES_EDIT_WINDOW_MS,
      notebookDocId: notebookDocId(lesson.teacherId, lesson.studentId),
      notebookEditable: await pairHasLesson(ctx, lesson.teacherId, lesson.studentId),
    };
  },
});

function sideNames(users: Map<Id<'users'>, Doc<'users'>>, id: Id<'users'>) {
  return users.get(id)?.displayName ?? '';
}

async function usersById(ctx: Ctx, ids: Id<'users'>[]) {
  const map = new Map<Id<'users'>, Doc<'users'>>();
  for (const id of new Set(ids)) {
    const user = await ctx.db.get(id);
    if (user) map.set(id, user);
  }
  return map;
}

/** The student's notebooks: one per teacher they have had a confirmed lesson with. */
export const myNotebooks = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', me._id))
      .order('desc')
      .take(500);
    const counted = rows.filter((row) => !NO_PAIR_STATUSES.has(row.status));
    const byTeacher = new Map<Id<'users'>, { lessons: number; lastAt: number; language: string }>();
    for (const row of counted) {
      const entry = byTeacher.get(row.teacherId);
      byTeacher.set(row.teacherId, {
        lessons: (entry?.lessons ?? 0) + 1,
        lastAt: Math.max(entry?.lastAt ?? 0, row.startsAt),
        // Rows come newest first: the first one is the latest language.
        language: entry?.language ?? row.language,
      });
    }
    const users = await usersById(ctx, [...byTeacher.keys()]);
    return [...byTeacher.entries()]
      .map(([teacherId, entry]) => ({
        teacherId,
        name: sideNames(users, teacherId),
        lessons: entry.lessons,
        lastAt: entry.lastAt,
        language: entry.language,
      }))
      .sort((a, b) => b.lastAt - a.lastAt);
  },
});

/** The teacher's students, each with the lessons so far and their latest learning profile. */
export const myStudents = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const rows = await ctx.db
      .query('lessons')
      .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', me._id))
      .order('desc')
      .take(500);
    const counted = rows.filter((row) => !NO_PAIR_STATUSES.has(row.status));
    const byStudent = new Map<
      Id<'users'>,
      {
        lessons: number;
        lastAt: number;
        language: string;
        level?: string;
        nextAt?: number;
        lastPastAt?: number;
      }
    >();
    const now = Date.now();
    for (const row of counted) {
      const entry = byStudent.get(row.studentId);
      // The next lesson is the earliest one still to come; rows are newest first, so keep the
      // smallest start that is not in the past.
      const upcoming = row.status === 'confirmed' && row.startsAt >= now;
      byStudent.set(row.studentId, {
        lessons: (entry?.lessons ?? 0) + 1,
        lastAt: Math.max(entry?.lastAt ?? 0, row.startsAt),
        // Rows come newest first: the first one is the latest.
        language: entry?.language ?? row.language,
        level: entry?.level ?? row.learningSnapshot?.level,
        nextAt: upcoming ? Math.min(entry?.nextAt ?? row.startsAt, row.startsAt) : entry?.nextAt,
        // The latest lesson that has started: `lastAt` also counts one still to come.
        lastPastAt:
          row.startsAt < now ? Math.max(entry?.lastPastAt ?? 0, row.startsAt) : entry?.lastPastAt,
      });
    }
    const users = await usersById(ctx, [...byStudent.keys()]);
    return [...byStudent.entries()]
      .map(([studentId, entry]) => ({
        studentId,
        name: sideNames(users, studentId),
        ...entry,
      }))
      .sort((a, b) => b.lastAt - a.lastAt);
  },
});

/** One notebook by the other person: opens for the pair when they have had a confirmed lesson. */
export const notebookWith = query({
  // A string, not `v.id`: the id comes from the address bar, and a malformed one is "not found",
  // not a validator error.
  args: { otherUserId: v.string() },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const otherUserId = ctx.db.normalizeId('users', args.otherUserId);
    const other = otherUserId ? await ctx.db.get(otherUserId) : null;
    if (!otherUserId || !other) return null;
    if (other._id === me._id) throw lessonError('NOT_FOUND');
    // Either of them can be the teacher: look for the lesson in both directions.
    let teacherId = me._id;
    let studentId = otherUserId;
    if (!(await pairHasLesson(ctx, teacherId, studentId))) {
      teacherId = otherUserId;
      studentId = me._id;
      if (!(await pairHasLesson(ctx, teacherId, studentId))) throw lessonError('FORBIDDEN');
    }
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', studentId))
      .order('desc')
      .take(100);
    return {
      docId: notebookDocId(teacherId, studentId),
      otherName: other.displayName,
      // The teacher sees the student's local time (the header of the student page); a student
      // does not get the teacher's zone from here.
      otherTimeZone: teacherId === me._id ? other.timeZone : null,
      myRole: teacherId === me._id ? ('teacher' as const) : ('student' as const),
      learning:
        teacherId === me._id
          ? (lessons.find((row) => row.teacherId === teacherId && row.learningSnapshot)
              ?.learningSnapshot ?? null)
          : null,
      lessons: lessons
        .filter((row) => row.teacherId === teacherId && !NO_PAIR_STATUSES.has(row.status))
        .map((row) => ({
          lessonId: row._id,
          startsAt: row.startsAt,
          language: row.language,
          kind: row.kind,
          status: row.status,
        })),
    };
  },
});

/**
 * "Add to notebook": appends text (a chat message, a selection from the notes) to one section of
 * the pair's notebook, creating it from the template when nobody has opened it yet.
 */
export const addToNotebook = mutation({
  args: {
    lessonId: v.id('lessons'),
    section: v.union(...NOTEBOOK_SECTIONS.map((section) => v.literal(section))),
    text: v.string(),
  },
  handler: async (ctx, { lessonId, section, text }) => {
    if (text.length > NOTEBOOK_ADD_ARG_MAX_CHARS) throw lessonError('TEXT_TOO_LONG');
    const { user, lesson } = await participantLesson(ctx, lessonId);
    if (!(await pairHasLesson(ctx, lesson.teacherId, lesson.studentId))) {
      throw lessonError('FORBIDDEN');
    }
    const id = notebookDocId(lesson.teacherId, lesson.studentId);
    let exists = true;
    try {
      await prosemirrorSync.getDoc(ctx, id, notesSchema);
    } catch {
      exists = false;
    }
    if (!exists) await prosemirrorSync.create(ctx, id, notebookTemplate(user.uiLanguage));
    let changed = false;
    await prosemirrorSync.transform(ctx, id, notesSchema, (doc) => {
      const tr = appendToNotebookSection(doc, section, text);
      changed = tr !== null;
      return tr;
    });
    if (!changed) throw lessonError('NOTEBOOK_SHAPE');
  },
});
