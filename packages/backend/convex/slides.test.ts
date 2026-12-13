/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  HOUR_MS,
  MAX_DECKS_PER_TEACHER,
  MINUTE_MS,
  SLIDE_UPLOADS_PER_DAY,
  SLIDE_UPLOAD_RULES,
} from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS;
const END = START + 50 * MINUTE_MS;
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'ela@example.com', name: 'Ela Student' },
  other: { subject: 'user_omar', email: 'omar@example.com', name: 'Omar Student' },
  teacher: { subject: 'user_tara', email: 'tara@example.com', name: 'Tara Teacher' },
  rival: { subject: 'user_rex', email: 'rex@example.com', name: 'Rex Teacher' },
};
type Who = keyof typeof people;

const R2_ENV = {
  R2_ACCOUNT_ID: 'acct123',
  R2_ACCESS_KEY_ID: 'AKIATEST',
  R2_SECRET_ACCESS_KEY: 'secret-for-tests',
  R2_BUCKET: 'test-bucket',
};

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  for (const [name, value] of Object.entries(R2_ENV)) vi.stubEnv(name, value);
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

const at = (time: number) => vi.setSystemTime(time);

async function setup() {
  const t = convexTest(schema, modules);
  const as = {} as Record<Who, ReturnType<typeof t.withIdentity>>;
  for (const [key, identity] of Object.entries(people)) {
    as[key as Who] = t.withIdentity(identity);
    await as[key as Who].mutation(api.users.syncMe, syncArgs);
  }
  for (const key of ['teacher', 'rival'] as const) {
    await t.mutation(internal.devTools.makeTeacher, {
      clerkId: people[key].subject,
      headline: 'Friendly Turkish teacher for you',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
      alwaysAvailable: true,
      instantBooking: true,
    });
  }
  const lessonId = (await t.mutation(internal.devTools.createTestLesson, {
    teacherClerkId: people.teacher.subject,
    studentClerkId: people.student.subject,
    startsInMin: 50 * 60,
    durationMin: 50,
  })) as Id<'lessons'>;
  await t.run(async (ctx) => await ctx.db.patch(lessonId, { startsAt: START, endsAt: END }));
  return { t, as, lessonId };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

async function addDeck(
  s: Awaited<ReturnType<typeof setup>>,
  who: Who = 'teacher',
  title = 'Verbs',
) {
  const upload = await s.as[who].mutation(api.slides.createUploadUrl, {
    contentType: 'application/pdf',
    size: 1234,
  });
  return await s.as[who].mutation(api.slides.register, {
    key: upload.key,
    contentType: 'application/pdf',
    size: 1234,
    title,
    pageCount: 12,
  });
}

describe('slide library', () => {
  it('signs an upload, registers the deck and lists it', async () => {
    const s = await setup();
    const upload = await s.as.teacher.mutation(api.slides.createUploadUrl, {
      contentType: 'application/pdf',
      size: 1234,
    });
    expect(upload.key).toMatch(/^slides\/.+\.pdf$/);
    expect(upload.headers['Content-Type']).toBe('application/pdf');
    expect(upload.url).toContain('test-bucket');
    await s.as.teacher.mutation(api.slides.register, {
      key: upload.key,
      contentType: 'application/pdf',
      size: 1234,
      title: '  Verbs  ',
      pageCount: 12,
    });
    const decks = await s.as.teacher.query(api.slides.mine, {});
    expect(decks).toMatchObject([{ title: 'Verbs', kind: 'pdf', pageCount: 12, size: 1234 }]);
  });

  it('is for teachers only', async () => {
    const s = await setup();
    expect(
      await code(
        s.as.student.mutation(api.slides.createUploadUrl, {
          contentType: 'application/pdf',
          size: 10,
        }),
      ),
    ).toBe('FORBIDDEN');
    expect(await code(s.as.student.query(api.slides.mine, {}))).toBe('FORBIDDEN');
  });

  it('refuses a type or size that is not allowed', async () => {
    const s = await setup();
    expect(
      await code(
        s.as.teacher.mutation(api.slides.createUploadUrl, { contentType: 'video/mp4', size: 10 }),
      ),
    ).toBe('INVALID_UPLOAD');
    expect(
      await code(
        s.as.teacher.mutation(api.slides.createUploadUrl, {
          contentType: 'application/pdf',
          size: SLIDE_UPLOAD_RULES.pdf.maxBytes + 1,
        }),
      ),
    ).toBe('INVALID_UPLOAD');
    expect(
      await code(
        s.as.teacher.mutation(api.slides.createUploadUrl, {
          contentType: 'application/pdf',
          size: 0,
        }),
      ),
    ).toBe('INVALID_UPLOAD');
  });

  it('limits the uploads of one day', async () => {
    const s = await setup();
    for (let i = 0; i < SLIDE_UPLOADS_PER_DAY; i += 1) {
      await s.as.teacher.mutation(api.slides.createUploadUrl, {
        contentType: 'image/png',
        size: 10,
      });
    }
    expect(
      await code(
        s.as.teacher.mutation(api.slides.createUploadUrl, { contentType: 'image/png', size: 10 }),
      ),
    ).toBe('UPLOAD_LIMIT');
  });

  it('only registers an upload the teacher made, once', async () => {
    const s = await setup();
    const upload = await s.as.teacher.mutation(api.slides.createUploadUrl, {
      contentType: 'application/pdf',
      size: 99,
    });
    const args = {
      key: upload.key,
      contentType: 'application/pdf',
      size: 99,
      title: 'A',
      pageCount: 3,
    };
    expect(await code(s.as.rival.mutation(api.slides.register, args))).toBe('UNKNOWN_UPLOAD');
    expect(
      await code(
        s.as.teacher.mutation(api.slides.register, { ...args, key: 'slides/x/other.pdf' }),
      ),
    ).toBe('UNKNOWN_UPLOAD');
    await s.as.teacher.mutation(api.slides.register, args);
    expect(await code(s.as.teacher.mutation(api.slides.register, args))).toBe('UNKNOWN_UPLOAD');
  });

  it('checks the title and the page count', async () => {
    const s = await setup();
    const upload = await s.as.teacher.mutation(api.slides.createUploadUrl, {
      contentType: 'application/pdf',
      size: 99,
    });
    const args = {
      key: upload.key,
      contentType: 'application/pdf',
      size: 99,
      title: 'A',
      pageCount: 3,
    };
    expect(await code(s.as.teacher.mutation(api.slides.register, { ...args, title: '   ' }))).toBe(
      'INVALID_TITLE',
    );
    expect(
      await code(s.as.teacher.mutation(api.slides.register, { ...args, title: 'x'.repeat(81) })),
    ).toBe('INVALID_TITLE');
    expect(await code(s.as.teacher.mutation(api.slides.register, { ...args, pageCount: 0 }))).toBe(
      'INVALID_PAGE_COUNT',
    );
    expect(
      await code(s.as.teacher.mutation(api.slides.register, { ...args, pageCount: 301 })),
    ).toBe('INVALID_PAGE_COUNT');
  });

  it('an image deck has exactly one page', async () => {
    const s = await setup();
    const upload = await s.as.teacher.mutation(api.slides.createUploadUrl, {
      contentType: 'image/png',
      size: 99,
    });
    const args = {
      key: upload.key,
      contentType: 'image/png',
      size: 99,
      title: 'Worksheet',
      pageCount: 2,
    };
    expect(await code(s.as.teacher.mutation(api.slides.register, args))).toBe('INVALID_PAGE_COUNT');
    await s.as.teacher.mutation(api.slides.register, { ...args, pageCount: 1 });
    expect((await s.as.teacher.query(api.slides.mine, {}))[0]!.kind).toBe('image');
  });

  it('stops at the size of the library', async () => {
    const s = await setup();
    await s.t.run(async (ctx) => {
      const teacher = (await ctx.db.query('users').collect()).find(
        (u) => u.clerkId === people.teacher.subject,
      )!;
      for (let i = 0; i < MAX_DECKS_PER_TEACHER; i += 1) {
        await ctx.db.insert('slideDecks', {
          teacherId: teacher._id,
          title: `Deck ${i}`,
          kind: 'pdf',
          key: `slides/x/${i}.pdf`,
          contentType: 'application/pdf',
          size: 1,
          pageCount: 1,
          createdAt: NOW + i,
        });
      }
    });
    const upload = await s.as.teacher.mutation(api.slides.createUploadUrl, {
      contentType: 'application/pdf',
      size: 99,
    });
    expect(
      await code(
        s.as.teacher.mutation(api.slides.register, {
          key: upload.key,
          contentType: 'application/pdf',
          size: 99,
          title: 'One too many',
          pageCount: 1,
        }),
      ),
    ).toBe('LIBRARY_FULL');
  });

  it('renames and removes only the teacher’s own decks', async () => {
    const s = await setup();
    const deckId = await addDeck(s);
    expect(await code(s.as.rival.mutation(api.slides.rename, { deckId, title: 'Mine now' }))).toBe(
      'NOT_FOUND',
    );
    expect(await code(s.as.rival.mutation(api.slides.remove, { deckId }))).toBe('NOT_FOUND');
    await s.as.teacher.mutation(api.slides.rename, { deckId, title: 'Irregular verbs' });
    expect((await s.as.teacher.query(api.slides.mine, {}))[0]!.title).toBe('Irregular verbs');
    await s.as.teacher.mutation(api.slides.remove, { deckId });
    expect(await s.as.teacher.query(api.slides.mine, {})).toEqual([]);
  });
});

describe('slides.forLesson', () => {
  it('gives both people in the lesson a read URL while the room can be open', async () => {
    const s = await setup();
    const deckId = await addDeck(s);
    at(START - 5 * MINUTE_MS);
    for (const who of ['teacher', 'student'] as const) {
      const deck = await s.as[who].query(api.slides.forLesson, { lessonId: s.lessonId, deckId });
      expect(deck).toMatchObject({ kind: 'pdf', title: 'Verbs', pageCount: 12 });
      expect(deck!.url).toContain('X-Amz-Signature');
    }
  });

  it('is closed before the room opens and after the signals window', async () => {
    const s = await setup();
    const deckId = await addDeck(s);
    expect(
      await code(s.as.student.query(api.slides.forLesson, { lessonId: s.lessonId, deckId })),
    ).toBe('ROOM_CLOSED');
    at(END + 2 * HOUR_MS);
    expect(
      await code(s.as.student.query(api.slides.forLesson, { lessonId: s.lessonId, deckId })),
    ).toBe('ROOM_CLOSED');
  });

  it('is not for people outside the lesson, nor for another teacher’s deck', async () => {
    const s = await setup();
    const deckId = await addDeck(s);
    const rivalDeck = await addDeck(s, 'rival', 'Not mine');
    at(START - 5 * MINUTE_MS);
    expect(
      await code(s.as.other.query(api.slides.forLesson, { lessonId: s.lessonId, deckId })),
    ).toBe('FORBIDDEN');
    expect(
      await s.as.student.query(api.slides.forLesson, { lessonId: s.lessonId, deckId: rivalDeck }),
    ).toBeNull();
  });
});

describe('lessonChat', () => {
  async function open() {
    const s = await setup();
    at(START - 5 * MINUTE_MS);
    return s;
  }
  const send = (s: Awaited<ReturnType<typeof setup>>, who: Who, clientId: string, text: string) =>
    s.as[who].mutation(api.lessonChat.send, { lessonId: s.lessonId, clientId, text });

  it('saves messages from both sides and lists them in order', async () => {
    const s = await open();
    await send(s, 'student', 'c1', 'Merhaba!');
    at(START - 4 * MINUTE_MS);
    await send(s, 'teacher', 'c2', 'Hello, Ela.');
    const asStudent = await s.as.student.query(api.lessonChat.list, { lessonId: s.lessonId });
    expect(asStudent.map((m) => [m.author, m.mine, m.text])).toEqual([
      ['student', true, 'Merhaba!'],
      ['teacher', false, 'Hello, Ela.'],
    ]);
    const asTeacher = await s.as.teacher.query(api.lessonChat.list, { lessonId: s.lessonId });
    expect(asTeacher.map((m) => m.mine)).toEqual([false, true]);
  });

  it('keeps the chat readable after the lesson, but only for the two people', async () => {
    const s = await open();
    await send(s, 'student', 'c1', 'See you');
    at(END + 5 * HOUR_MS);
    expect(await s.as.student.query(api.lessonChat.list, { lessonId: s.lessonId })).toHaveLength(1);
    expect(await code(s.as.other.query(api.lessonChat.list, { lessonId: s.lessonId }))).toBe(
      'FORBIDDEN',
    );
    expect(await code(send(s, 'student', 'c2', 'too late'))).toBe('ROOM_CLOSED');
  });

  it('saves a retried message once', async () => {
    const s = await open();
    const first = await send(s, 'student', 'same', 'Hello');
    const again = await send(s, 'student', 'same', 'Hello');
    expect(again.id).toBe(first.id);
    expect(await s.as.student.query(api.lessonChat.list, { lessonId: s.lessonId })).toHaveLength(1);
  });

  it('removes contact details before the pair’s first paid lesson, and returns what it saved', async () => {
    const s = await open();
    const sent = await send(s, 'student', 'c1', 'Write me at ela@example.com or on WhatsApp');
    expect(sent.blocked).toBe(true);
    expect(sent.text).not.toContain('ela@example.com');
    expect(sent.text.toLowerCase()).not.toContain('whatsapp');
    expect(await code(send(s, 'student', 'c2', 'ela@example.com'))).toBe('CONTACT_ONLY');
  });

  it('keeps contact details once the pair has had a paid lesson', async () => {
    const s = await open();
    await s.t.run(async (ctx) => {
      const lesson = (await ctx.db.get(s.lessonId))!;
      await ctx.db.insert('conversations', {
        studentId: lesson.studentId,
        teacherId: lesson.teacherId,
        lastMessageAt: NOW,
        firstPaidLessonAt: NOW,
        createdAt: NOW,
      });
    });
    const sent = await send(s, 'student', 'c1', 'My e-mail is ela@example.com');
    expect(sent.blocked).toBe(false);
    expect(sent.text).toContain('ela@example.com');
  });

  it('refuses empty and over-long messages and floods', async () => {
    const s = await open();
    expect(await code(send(s, 'student', 'e', '   '))).toBe('INVALID_MESSAGE');
    expect(await code(send(s, 'student', 'l', 'x'.repeat(1001)))).toBe('INVALID_MESSAGE');
    for (let i = 0; i < 30; i += 1) await send(s, 'student', `f${i}`, `message ${i}`);
    expect(await code(send(s, 'student', 'f30', 'one more'))).toBe('RATE_LIMIT');
    // The other side is not affected by the student's flood.
    await send(s, 'teacher', 't1', 'Calm down');
  });

  it('is closed before the room opens', async () => {
    const s = await setup();
    expect(await code(send(s, 'student', 'c1', 'early'))).toBe('ROOM_CLOSED');
  });
});
