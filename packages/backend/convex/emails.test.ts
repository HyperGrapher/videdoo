/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HOUR_MS } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { sendViaResend } from './emails';
import { canEmail, interpolate, renderEmail } from './lib/email';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);
const NOW = Date.parse('2026-06-01T08:00:00Z');
const START = NOW + 50 * HOUR_MS;
const syncArgs = { timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'delivered+ela@resend.dev', name: 'Ela Student' },
  teacher: { subject: 'user_tara', email: 'delivered+tara@resend.dev', name: 'Tara Teacher' },
};
type Who = keyof typeof people;

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(NOW);
  // The Resend key is only set while a test sends on purpose (withKey): scheduled sends from the
  // booking code run on real timers and must not reach the mocked fetch.
  vi.stubEnv('RESEND_API_KEY', '');
  vi.stubEnv('EMAIL_FROM', 'videdoo <no-reply@videdoo.test>');
  vi.stubEnv('APP_URL', 'https://app.videdoo.test');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
});

async function withKey<T>(run: () => Promise<T>): Promise<T> {
  vi.stubEnv('RESEND_API_KEY', 're_test_key');
  try {
    return await run();
  } finally {
    vi.stubEnv('RESEND_API_KEY', '');
  }
}

function mockFetch(status = 200) {
  const fn = vi.fn(async () => new Response('{}', { status }));
  vi.stubGlobal('fetch', fn);
  return fn;
}

type Sent = {
  to: string[];
  subject: string;
  html: string;
  text: string;
  attachments?: { filename: string; content: string; content_type: string }[];
};
function sentMail(fn: ReturnType<typeof mockFetch>, call = 0): Sent {
  const init = (fn.mock.calls[call] as unknown as [string, RequestInit])[1];
  return JSON.parse(init.body as string) as Sent;
}

async function setup(uiLanguage: 'en' | 'tr' = 'en') {
  const t = convexTest(schema, modules);
  const as = {} as Record<Who, ReturnType<typeof t.withIdentity>>;
  for (const [key, identity] of Object.entries(people)) {
    as[key as Who] = t.withIdentity(identity);
    await as[key as Who].mutation(api.users.syncMe, { ...syncArgs, uiLanguage });
  }
  await t.mutation(internal.devTools.makeTeacher, {
    clerkId: people.teacher.subject,
    headline: 'Friendly Turkish teacher for you',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: false,
  });
  const teacherId = await t.run(async (ctx) => {
    const user = await ctx.db
      .query('users')
      .filter((q) => q.eq(q.field('clerkId'), people.teacher.subject))
      .unique();
    return user!._id;
  });
  await as.student.mutation(api.wallet.topUp, { credits: 100, idempotencyKey: 'key-ela-100-0001' });
  const book = async () =>
    (
      await as.student.mutation(api.lessons.book, {
        teacherId,
        language: 'tr',
        kind: 'single',
        durationMin: 50,
        startsAt: START,
      })
    ).lessonId;
  const noticeFor = async (who: Who, kind: string) => {
    const list = await as[who].query(api.notifications.list, {});
    return list.find((n) => n.kind === kind)!._id as Id<'notifications'>;
  };
  const send = async (who: Who, kind: string) => {
    const notificationId = await noticeFor(who, kind);
    return await withKey(
      async () => await t.action(internal.emails.sendNotification, { notificationId }),
    );
  };
  return { t, as, teacherId, book, noticeFor, send };
}

describe('the e-mail text', () => {
  it('fills {{values}} and leaves unknown ones empty', () => {
    expect(interpolate('Hi {{name}}, {{x}}!', { name: 'Ela' })).toBe('Hi Ela, !');
  });

  it('skips addresses Resend would refuse and keeps its test addresses', () => {
    expect(canEmail('someone@example.com')).toBe(false);
    expect(canEmail('someone@demo.videdoo.test')).toBe(false);
    expect(canEmail('delivered+e2e-student+clerk_test@resend.dev')).toBe(true);
    expect(canEmail('real.person@gmail.com')).toBe(true);
    expect(canEmail('no-at-sign')).toBe(false);
  });

  const content = {
    recipientName: 'Ela <b>Student</b>',
    subject: 'Your lesson is confirmed',
    lines: ['Tara accepted your lesson on Wednesday, 3 June 2026 at 13:00.'],
    buttonUrl: 'https://app.videdoo.test/app/lessons',
    settingsUrl: 'https://app.videdoo.test/app/settings',
  };

  it('renders English and Turkish and escapes the name', () => {
    const en = renderEmail({ ...content, language: 'en' });
    expect(en.html).toContain('Hi Ela &lt;b&gt;Student&lt;/b&gt;,');
    expect(en.html).not.toContain('<b>Student');
    expect(en.html).toContain('href="https://app.videdoo.test/app/lessons"');
    expect(en.text).toMatchInlineSnapshot(`
      "Hi Ela <b>Student</b>,

      Tara accepted your lesson on Wednesday, 3 June 2026 at 13:00.

      Open videdoo: https://app.videdoo.test/app/lessons

      You get this e-mail because of your videdoo account. You can turn e-mails off in Settings.
      E-mail settings: https://app.videdoo.test/app/settings"
    `);
    const tr = renderEmail({ ...content, language: 'tr' });
    expect(tr.text).toContain('Merhaba Ela <b>Student</b>,');
    expect(tr.text).toContain("videdoo'yu aç: https://app.videdoo.test/app/lessons");
    expect(tr.html).toContain('<html lang="tr">');
  });
});

describe('sending through Resend', () => {
  const mail = { subject: 's', html: '<p>h</p>', text: 'h', to: 'delivered@resend.dev' };

  it('posts the mail with the key and an idempotency key', async () => {
    const fn = mockFetch();
    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    expect(await sendViaResend(mail, 'k-1')).toBe('sent');
    const [url, init] = fn.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe('https://api.resend.com/emails');
    expect(init.headers).toMatchObject({
      Authorization: 'Bearer re_test_key',
      'Idempotency-Key': 'k-1',
    });
    expect(sentMail(fn).to).toEqual(['delivered@resend.dev']);
  });

  it('does nothing without a key or sender', async () => {
    const fn = mockFetch();
    expect(await sendViaResend(mail, 'k-2')).toBe('skipped');
    expect(fn).not.toHaveBeenCalled();
  });

  it('retries a server error and gives up after three tries', async () => {
    vi.useRealTimers();
    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    const responses = [500, 429, 200];
    const fn = vi.fn(async () => new Response('{}', { status: responses.shift() ?? 200 }));
    expect(await sendViaResend(mail, 'k-3', fn as unknown as typeof fetch)).toBe('sent');
    expect(fn).toHaveBeenCalledTimes(3);
    const failing = vi.fn(async () => new Response('{}', { status: 503 }));
    expect(await sendViaResend(mail, 'k-4', failing as unknown as typeof fetch)).toBe('failed');
    expect(failing).toHaveBeenCalledTimes(3);
  }, 15_000);

  it('does not retry a refusal', async () => {
    const fn = mockFetch(422);
    vi.stubEnv('RESEND_API_KEY', 're_test_key');
    expect(await sendViaResend(mail, 'k-5')).toBe('failed');
    expect(fn).toHaveBeenCalledTimes(1);
  });
});

describe('booking e-mails', () => {
  it('tells the teacher about a request, in their language, with a link to the requests', async () => {
    const s = await setup('tr');
    const fn = mockFetch();
    await s.book();
    expect(await s.send('teacher', 'lesson_requested')).toBe('sent');
    const mail = sentMail(fn);
    expect(mail.to).toEqual([people.teacher.email]);
    expect(mail.subject).toBe('Ela Student yeni bir ders istedi');
    expect(mail.text).toContain('https://app.videdoo.test/teach/requests');
    expect(mail.text).toContain('Merhaba Tara Teacher,');
    expect(mail.attachments).toBeUndefined();
  });

  it('attaches a calendar invitation when the lesson is accepted', async () => {
    const s = await setup();
    const fn = mockFetch();
    const lessonId = await s.book();
    await s.as.teacher.mutation(api.lessons.accept, { lessonId });
    expect(await s.send('student', 'lesson_accepted')).toBe('sent');
    const mail = sentMail(fn);
    expect(mail.subject).toBe('Your lesson is confirmed');
    expect(mail.text).toContain('https://app.videdoo.test/app/lessons');
    const [file] = mail.attachments!;
    expect(file!.filename).toBe('lesson.ics');
    expect(file!.content_type).toContain('method=REQUEST');
    const ics = atob(file!.content);
    expect(ics).toContain(`UID:lesson-${lessonId}@videdoo`);
    expect(ics).toContain('SEQUENCE:1');
    expect(ics).toContain('STATUS:CONFIRMED');
    expect(ics).toContain('DTSTART:20260603T100000Z');
    expect(ics).toContain('SUMMARY:videdoo: Turkish with Tara Teacher');
  });

  it('sends a cancellation that removes the event', async () => {
    const s = await setup();
    const fn = mockFetch();
    const lessonId = await s.book();
    await s.as.teacher.mutation(api.lessons.accept, { lessonId });
    await s.as.student.mutation(api.lessons.cancel, { lessonId });
    expect(await s.send('teacher', 'lesson_cancelled')).toBe('sent');
    const ics = atob(sentMail(fn).attachments![0]!.content);
    expect(ics).toContain('METHOD:CANCEL');
    expect(ics).toContain('STATUS:CANCELLED');
    expect(ics).toContain('SEQUENCE:2');
    expect(ics).not.toContain('VALARM');
  });

  it('e-mails the 24 h and 1 h reminders but not the 10 minute one', async () => {
    const s = await setup();
    const fn = mockFetch();
    const lessonId = await s.book();
    await s.as.teacher.mutation(api.lessons.accept, { lessonId });
    const results: string[] = [];
    for (const lead of [24 * HOUR_MS, HOUR_MS, 10 * 60_000]) {
      vi.setSystemTime(START - lead);
      await s.t.mutation(internal.lessons.sendReminder, { lessonId, forStartsAt: START });
    }
    const reminders = (await s.as.student.query(api.notifications.list, {})).filter(
      (n) => n.kind === 'lesson_reminder',
    );
    expect(reminders.map((n) => n.data?.minutesBefore).sort((a, b) => a! - b!)).toEqual([
      10, 60, 1440,
    ]);
    for (const n of reminders) {
      results.push(
        await withKey(
          async () => await s.t.action(internal.emails.sendNotification, { notificationId: n._id }),
        ),
      );
    }
    expect(results.filter((r) => r === 'sent')).toHaveLength(2);
    const texts = fn.mock.calls.map((_, i) => sentMail(fn, i).text);
    expect(texts.some((x) => x.includes('starts in 24 hours'))).toBe(true);
    expect(texts.some((x) => x.includes('starts in 1 hour'))).toBe(true);
  });

  it('skips when e-mails are off, the address is a dummy one or the person is suspended', async () => {
    const s = await setup();
    const fn = mockFetch();
    await s.book();
    const notificationId = await s.noticeFor('teacher', 'lesson_requested');
    const run = async () =>
      await withKey(
        async () => await s.t.action(internal.emails.sendNotification, { notificationId }),
      );
    await s.as.teacher.mutation(api.users.updateSettings, { emailNotifications: false });
    expect(await run()).toBe('skipped');
    await s.as.teacher.mutation(api.users.updateSettings, { emailNotifications: true });
    await s.t.run(async (ctx) => await ctx.db.patch(s.teacherId, { email: 'x@example.com' }));
    expect(await run()).toBe('skipped');
    await s.t.run(async (ctx) =>
      ctx.db.patch(s.teacherId, { email: people.teacher.email, status: 'suspended' }),
    );
    expect(await run()).toBe('skipped');
    expect(fn).not.toHaveBeenCalled();
  });

  it('does not e-mail an in-app-only notice', async () => {
    const s = await setup();
    const fn = mockFetch();
    const { t, as, teacherId } = s;
    await as.student.mutation(api.messages.start, { otherUserId: teacherId });
    const conversationId = (await as.student.query(api.messages.listConversations, {}))[0]!._id;
    await as.student.mutation(api.messages.send, { conversationId, body: 'hello' });
    expect(await s.send('teacher', 'new_message')).toBe('skipped');
    expect(fn).not.toHaveBeenCalled();
    expect(t).toBeDefined();
  });
});

describe('the message digest', () => {
  it('writes one e-mail for the unread run, in the right area', async () => {
    const s = await setup();
    const fn = mockFetch();
    const recipientId = s.teacherId;
    expect(
      await withKey(
        async () =>
          await s.t.action(internal.emails.sendMessageDigest, {
            recipientId,
            senderName: 'Ela Student',
            unread: 3,
            area: 'teacher',
          }),
      ),
    ).toBe('sent');
    const mail = sentMail(fn);
    expect(mail.subject).toBe('3 unread messages from Ela Student');
    expect(mail.text).toContain('https://app.videdoo.test/teach/messages');
  });
});
