/// <reference types="vite/client" />
import prosemirrorSync from '@convex-dev/prosemirror-sync/test';
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  EMPTY_NOTES,
  HOUR_MS,
  NOTES_EDIT_WINDOW_MS,
  lessonDocId,
  notebookDocId,
} from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'ela@example.com', name: 'Ela Student' },
  other: { subject: 'user_omar', email: 'omar@example.com', name: 'Omar Student' },
  teacher: { subject: 'user_tara', email: 'tara@example.com', name: 'Tara Teacher' },
};
type Who = keyof typeof people;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = convexTest(schema, modules);
  prosemirrorSync.register(t);
  const as = {} as Record<Who, ReturnType<typeof t.withIdentity>>;
  const ids = {} as Record<Who, Id<'users'>>;
  for (const [key, identity] of Object.entries(people)) {
    as[key as Who] = t.withIdentity(identity);
    await as[key as Who].mutation(api.users.syncMe, syncArgs);
    ids[key as Who] = (await t.run(async (ctx) => {
      const user = await ctx.db
        .query('users')
        .filter((q) => q.eq(q.field('clerkId'), identity.subject))
        .unique();
      return user!._id;
    })) as Id<'users'>;
  }
  await t.mutation(internal.devTools.makeTeacher, {
    clerkId: people.teacher.subject,
    headline: 'Friendly Turkish teacher for you',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: true,
  });
  const lessonId = (await t.mutation(internal.devTools.createTestLesson, {
    teacherClerkId: people.teacher.subject,
    studentClerkId: people.student.subject,
    startsInMin: 120,
    durationMin: 50,
  })) as Id<'lessons'>;
  // The lesson starts a bit later than asked (the first free time); read the real end.
  const endsAt = (await t.run(async (ctx) => (await ctx.db.get(lessonId))!.endsAt)) as number;
  return { t, as, ids, lessonId, endsAt };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

const content = (text: string) =>
  JSON.stringify({
    type: 'doc',
    content: [{ type: 'paragraph', content: [{ type: 'text', text }] }],
  });

describe('lesson notes access', () => {
  it('opens for the teacher and the student, and for nobody else', async () => {
    const s = await setup();
    const id = lessonDocId(s.lessonId);
    for (const who of ['student', 'teacher'] as const) {
      expect(await s.as[who].query(api.notes.getSnapshot, { id })).toEqual({ content: null });
    }
    expect(await code(s.as.other.query(api.notes.getSnapshot, { id }))).toBe('FORBIDDEN');
    expect(await code(s.t.query(api.notes.getSnapshot, { id }))).toBe('UNAUTHENTICATED');
    expect(await code(s.as.other.query(api.notes.lessonNotes, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
  });

  it('both write to the same document', async () => {
    const s = await setup();
    const id = lessonDocId(s.lessonId);
    await s.as.teacher.mutation(api.notes.submitSnapshot, {
      id,
      version: 1,
      content: JSON.stringify(EMPTY_NOTES),
    });
    const read = await s.as.student.query(api.notes.getSnapshot, { id });
    expect(read).toMatchObject({ version: 1 });
    expect(
      await code(
        s.as.other.mutation(api.notes.submitSteps, {
          id,
          version: 1,
          clientId: 'x',
          steps: [],
        }),
      ),
    ).toBe('FORBIDDEN');
  });

  it('can be written until 24 hours after the lesson, then only read', async () => {
    const s = await setup();
    const id = lessonDocId(s.lessonId);
    await s.as.student.mutation(api.notes.submitSnapshot, {
      id,
      version: 1,
      content: content('hello'),
    });
    const info = () => s.as.student.query(api.notes.lessonNotes, { lessonId: s.lessonId });
    expect(await info()).toMatchObject({ docId: id, editable: true });
    vi.setSystemTime(s.endsAt + NOTES_EDIT_WINDOW_MS - 1);
    expect((await info()).editable).toBe(true);
    vi.setSystemTime(s.endsAt + NOTES_EDIT_WINDOW_MS + 1);
    const locked = await info();
    expect(locked.editable).toBe(false);
    expect(locked.lockedAt).toBe(s.endsAt + NOTES_EDIT_WINDOW_MS);
    expect(
      await code(
        s.as.teacher.mutation(api.notes.submitSnapshot, {
          id,
          version: 2,
          content: content('late'),
        }),
      ),
    ).toBe('NOTES_LOCKED');
    expect(await s.as.teacher.query(api.notes.getSnapshot, { id })).toMatchObject({ version: 1 });
  });

  it('are closed for a lesson that was cancelled', async () => {
    const s = await setup();
    await s.t.run(
      async (ctx) => await ctx.db.patch(s.lessonId, { status: 'cancelled_by_student' }),
    );
    expect(
      await code(
        s.as.student.mutation(api.notes.submitSnapshot, {
          id: lessonDocId(s.lessonId),
          version: 1,
          content: content('x'),
        }),
      ),
    ).toBe('NOTES_LOCKED');
  });

  it('refuses ids that are not documents', async () => {
    const s = await setup();
    for (const id of ['', 'lesson:nope', 'pair:a', 'foo:bar', 'lesson:a:b']) {
      expect(await code(s.as.student.query(api.notes.getSnapshot, { id }))).toBe('NOT_FOUND');
    }
  });
});

describe('the notebook', () => {
  it('opens for the pair across lessons, never read-only, and for nobody else', async () => {
    const s = await setup();
    const id = notebookDocId(s.ids.teacher, s.ids.student);
    await s.as.student.mutation(api.notes.submitSnapshot, {
      id,
      version: 1,
      content: content('one'),
    });
    // Long after the lesson the notebook is still open.
    vi.setSystemTime(s.endsAt + 400 * HOUR_MS);
    expect(await s.as.teacher.query(api.notes.getSnapshot, { id })).toMatchObject({ version: 1 });
    await s.as.teacher.mutation(api.notes.submitSteps, {
      id,
      version: 1,
      clientId: 'c',
      steps: [],
    });
    expect(await code(s.as.other.query(api.notes.getSnapshot, { id }))).toBe('FORBIDDEN');
    // A pair without a confirmed lesson has no notebook.
    const stranger = notebookDocId(s.ids.teacher, s.ids.other);
    expect(await code(s.as.teacher.query(api.notes.getSnapshot, { id: stranger }))).toBe(
      'FORBIDDEN',
    );
    // The same two people the other way round are not a pair either.
    const swapped = notebookDocId(s.ids.student, s.ids.teacher);
    expect(await code(s.as.student.query(api.notes.getSnapshot, { id: swapped }))).toBe(
      'FORBIDDEN',
    );
  });

  it('is the same document from every lesson of the pair', async () => {
    const s = await setup();
    const second = (await s.t.mutation(internal.devTools.createTestLesson, {
      teacherClerkId: people.teacher.subject,
      studentClerkId: people.student.subject,
      startsInMin: 60 * 24,
      durationMin: 25,
    })) as Id<'lessons'>;
    const first = await s.as.student.query(api.notes.lessonNotes, { lessonId: s.lessonId });
    const next = await s.as.student.query(api.notes.lessonNotes, { lessonId: second });
    expect(next.notebookDocId).toBe(first.notebookDocId);
    expect(next.docId).not.toBe(first.docId);
    expect(first.notebookEditable).toBe(true);
  });

  it('is not open while the only lesson is a request nobody answered', async () => {
    const s = await setup();
    await s.t.run(async (ctx) => await ctx.db.patch(s.lessonId, { status: 'requested' }));
    expect(await s.as.teacher.query(api.notes.lessonNotes, { lessonId: s.lessonId })).toMatchObject(
      { notebookEditable: false },
    );
    expect(
      await code(
        s.as.teacher.query(api.notes.getSnapshot, {
          id: notebookDocId(s.ids.teacher, s.ids.student),
        }),
      ),
    ).toBe('FORBIDDEN');
  });
});

describe('notes.addToNotebook', () => {
  const doc = async (s: Awaited<ReturnType<typeof setup>>) => {
    const read = await s.as.teacher.query(api.notes.getSnapshot, {
      id: notebookDocId(s.ids.teacher, s.ids.student),
    });
    return 'content' in read && read.content ? read.content : '';
  };

  it('creates the notebook from the template and adds to the chosen section', async () => {
    const s = await setup();
    await s.as.student.mutation(api.notes.addToNotebook, {
      lessonId: s.lessonId,
      section: 'corrections',
      text: 'I goed -> I went',
    });
    await s.as.teacher.mutation(api.notes.addToNotebook, {
      lessonId: s.lessonId,
      section: 'vocabulary',
      text: 'la mesa',
    });
    await s.as.teacher.mutation(api.notes.addToNotebook, {
      lessonId: s.lessonId,
      section: 'homework',
      text: 'Write five sentences',
    });
    const text = await doc(s);
    expect(text).toContain('I goed -> I went');
    expect(text).toContain('la mesa');
    expect(text).toContain('Write five sentences');
    // The headings come from the template in the first person's language.
    expect(text).toContain('Vocabulary');
    expect(text.indexOf('la mesa')).toBeLessThan(text.indexOf('I goed'));
    expect(text.indexOf('I goed')).toBeLessThan(text.indexOf('Write five'));
  });

  it('refuses text over 2000 characters', async () => {
    const s = await setup();
    expect(
      await code(
        s.as.student.mutation(api.notes.addToNotebook, {
          lessonId: s.lessonId,
          section: 'vocabulary',
          text: 'x'.repeat(2001),
        }),
      ),
    ).toBe('TEXT_TOO_LONG');
    await s.as.student.mutation(api.notes.addToNotebook, {
      lessonId: s.lessonId,
      section: 'vocabulary',
      text: 'x'.repeat(2000),
    });
  });

  it('refuses a stranger and empty text', async () => {
    const s = await setup();
    expect(
      await code(
        s.as.other.mutation(api.notes.addToNotebook, {
          lessonId: s.lessonId,
          section: 'vocabulary',
          text: 'x',
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(
      await code(
        s.as.student.mutation(api.notes.addToNotebook, {
          lessonId: s.lessonId,
          section: 'vocabulary',
          text: '   ',
        }),
      ),
    ).toBe('NOTEBOOK_SHAPE');
  });
});

describe('notebook lists', () => {
  it("lists the student's teachers and the teacher's students", async () => {
    const s = await setup();
    expect(await s.as.student.query(api.notes.myNotebooks, {})).toMatchObject([
      { teacherId: s.ids.teacher, name: 'Tara Teacher', lessons: 1, language: expect.any(String) },
    ]);
    expect(await s.as.teacher.query(api.notes.myStudents, {})).toMatchObject([
      { studentId: s.ids.student, name: 'Ela Student', lessons: 1 },
    ]);
    expect(await s.as.other.query(api.notes.myNotebooks, {})).toEqual([]);
  });

  it('shows the teacher the next lesson of a student, and none once it has passed', async () => {
    const s = await setup();
    const startsAt = (await s.t.run(
      async (ctx) => (await ctx.db.get(s.lessonId))!.startsAt,
    )) as number;
    const [upcoming] = await s.as.teacher.query(api.notes.myStudents, {});
    expect(upcoming?.nextAt).toBe(startsAt);
    // Nothing has been taught yet: the one lesson is still to come.
    expect(upcoming?.lastPastAt).toBeUndefined();

    // A second, earlier confirmed lesson becomes the next one.
    const earlier = startsAt - 60 * 60_000;
    await s.t.run(async (ctx) => {
      const row = (await ctx.db.get(s.lessonId))!;
      const { _id, _creationTime, ...copy } = row;
      void _id;
      void _creationTime;
      await ctx.db.insert('lessons', { ...copy, startsAt: earlier, endsAt: earlier + 25 * 60_000 });
    });
    const [two] = await s.as.teacher.query(api.notes.myStudents, {});
    expect(two?.lessons).toBe(2);
    expect(two?.nextAt).toBe(earlier);

    // Nothing is upcoming once both have started.
    await s.t.run(async (ctx) => {
      for (const row of await ctx.db.query('lessons').collect()) {
        await ctx.db.patch(row._id, { status: 'completed', startsAt: Date.now() - 3_600_000 });
      }
    });
    const [past] = await s.as.teacher.query(api.notes.myStudents, {});
    expect(past?.nextAt).toBeUndefined();
    expect(past?.lastPastAt).toBeLessThan(Date.now());
  });

  it("gives the teacher the student's time zone and the student nothing", async () => {
    const s = await setup();
    const asTeacher = await s.as.teacher.query(api.notes.notebookWith, {
      otherUserId: s.ids.student,
    });
    const asStudent = await s.as.student.query(api.notes.notebookWith, {
      otherUserId: s.ids.teacher,
    });
    expect(typeof asTeacher?.otherTimeZone).toBe('string');
    expect(asStudent?.otherTimeZone).toBeNull();
  });

  it('opens a notebook by the other person from either side', async () => {
    const s = await setup();
    const asStudent = await s.as.student.query(api.notes.notebookWith, {
      otherUserId: s.ids.teacher,
    });
    const asTeacher = await s.as.teacher.query(api.notes.notebookWith, {
      otherUserId: s.ids.student,
    });
    expect(asStudent?.docId).toBe(asTeacher?.docId);
    expect(asStudent?.myRole).toBe('student');
    expect(asTeacher?.myRole).toBe('teacher');
    expect(asTeacher?.lessons).toHaveLength(1);
    expect(
      await code(s.as.other.query(api.notes.notebookWith, { otherUserId: s.ids.teacher })),
    ).toBe('FORBIDDEN');
  });

  it('answers null for an id that is malformed or not a user, instead of throwing', async () => {
    const s = await setup();
    expect(await s.as.teacher.query(api.notes.notebookWith, { otherUserId: 'nope' })).toBeNull();
    expect(
      await s.as.teacher.query(api.notes.notebookWith, { otherUserId: 'x'.repeat(32) }),
    ).toBeNull();
  });
});
