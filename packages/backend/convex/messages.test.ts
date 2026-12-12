/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MESSAGES_PER_MINUTE } from '@videdoo/shared';
import { api, internal } from './_generated/api';
import type { Id } from './_generated/dataModel';
import { markFirstPaidLesson } from './messages';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);
const NOW = Date.parse('2026-06-01T08:00:00Z');
const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
const people = {
  student: { subject: 'user_ela', email: 'delivered+ela@resend.dev', name: 'Ela Student' },
  other: { subject: 'user_omar', email: 'delivered+omar@resend.dev', name: 'Omar Student' },
  teacher: { subject: 'user_tara', email: 'delivered+tara@resend.dev', name: 'Tara Teacher' },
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
  const as = {} as Record<Who, ReturnType<typeof t.withIdentity>>;
  for (const [key, identity] of Object.entries(people)) {
    as[key as Who] = t.withIdentity(identity);
    await as[key as Who].mutation(api.users.syncMe, syncArgs);
  }
  await t.mutation(internal.devTools.makeTeacher, {
    clerkId: people.teacher.subject,
    headline: 'Friendly Turkish teacher for you',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
    instantBooking: false,
  });
  const ids = {} as Record<Who, Id<'users'>>;
  for (const key of Object.keys(people) as Who[]) {
    ids[key] = await t.run(async (ctx) => {
      const user = await ctx.db
        .query('users')
        .filter((q) => q.eq(q.field('clerkId'), people[key].subject))
        .unique();
      return user!._id;
    });
  }
  const conversation = await as.student.mutation(api.messages.start, { otherUserId: ids.teacher });
  const scheduledNames = async () =>
    await t.run(async (ctx) =>
      (await ctx.db.system.query('_scheduled_functions').collect()).map((f) => f.name),
    );
  return { t, as, ids, conversation, scheduledNames };
}

async function code(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('starting a conversation', () => {
  it('a student opens one with a visible teacher, and asking again finds the same one', async () => {
    const { as, ids, conversation } = await setup();
    expect(await as.student.mutation(api.messages.start, { otherUserId: ids.teacher })).toBe(
      conversation,
    );
    const list = await as.teacher.query(api.messages.listConversations, {});
    expect(list).toHaveLength(1);
    expect(list[0]!.otherName).toBe('Ela Student');
    expect(list[0]!.myRole).toBe('teacher');
  });

  it('refuses a message to a student, to yourself, and to nobody', async () => {
    const { as, ids } = await setup();
    expect(await code(as.student.mutation(api.messages.start, { otherUserId: ids.other }))).toBe(
      'FORBIDDEN',
    );
    expect(await code(as.student.mutation(api.messages.start, { otherUserId: ids.student }))).toBe(
      'FORBIDDEN',
    );
  });

  it('a teacher can only start one with a student they share a lesson with', async () => {
    const { as, ids } = await setup();
    expect(await code(as.teacher.mutation(api.messages.start, { otherUserId: ids.other }))).toBe(
      'FORBIDDEN',
    );
  });
});

describe('sending and reading', () => {
  it('delivers a message, counts it as unread for the other side and clears it when read', async () => {
    const { as, conversation } = await setup();
    await as.student.mutation(api.messages.send, { conversationId: conversation, body: 'Hello!' });
    expect(await as.teacher.query(api.messages.unreadCount, {})).toBe(1);
    expect(await as.student.query(api.messages.unreadCount, {})).toBe(0);
    const before = await as.teacher.query(api.messages.thread, { conversationId: conversation });
    expect(before.messages.map((m) => [m.mine, m.body, m.read])).toEqual([
      [false, 'Hello!', false],
    ]);
    await as.teacher.mutation(api.messages.markRead, { conversationId: conversation });
    expect(await as.teacher.query(api.messages.unreadCount, {})).toBe(0);
    const seen = await as.student.query(api.messages.thread, { conversationId: conversation });
    expect(seen.messages[0]!.read).toBe(true);
  });

  it('keeps a conversation private to its two people', async () => {
    const { as, conversation } = await setup();
    expect(await code(as.other.query(api.messages.thread, { conversationId: conversation }))).toBe(
      'NOT_FOUND',
    );
    expect(
      await code(
        as.other.mutation(api.messages.send, { conversationId: conversation, body: 'hi' }),
      ),
    ).toBe('NOT_FOUND');
  });

  it('refuses empty and over-long messages', async () => {
    const { as, conversation } = await setup();
    for (const body of ['   ', 'x'.repeat(2001)]) {
      expect(
        await code(as.student.mutation(api.messages.send, { conversationId: conversation, body })),
      ).toBe('INVALID_MESSAGE');
    }
  });

  it('refuses a flood', async () => {
    const { as, conversation } = await setup();
    for (let i = 0; i < MESSAGES_PER_MINUTE; i++) {
      await as.student.mutation(api.messages.send, { conversationId: conversation, body: `m${i}` });
    }
    expect(
      await code(
        as.student.mutation(api.messages.send, { conversationId: conversation, body: 'more' }),
      ),
    ).toBe('RATE_LIMIT');
  });
});

describe('the contact filter', () => {
  it('removes contact details until the pair has had a paid lesson, and says so', async () => {
    const { as, conversation } = await setup();
    const result = await as.student.mutation(api.messages.send, {
      conversationId: conversation,
      body: 'Write me at ela@mail.org or call +90 555 123 45 67 about the lesson',
    });
    expect(result.blockedContent).toBe(true);
    const { messages } = await as.teacher.query(api.messages.thread, {
      conversationId: conversation,
    });
    expect(messages[0]!.blockedContent).toBe(true);
    expect(messages[0]!.body).not.toMatch(/ela@|555/);
    expect(messages[0]!.body).toContain('about the lesson');
  });

  it('refuses a message that is only contact details', async () => {
    const { as, conversation } = await setup();
    expect(
      await code(
        as.student.mutation(api.messages.send, {
          conversationId: conversation,
          body: 'ela@mail.org',
        }),
      ),
    ).toBe('CONTACT_ONLY');
  });

  it('keeps links to our own site', async () => {
    vi.stubEnv('APP_URL', 'https://app.videdoo.example');
    const { as, conversation } = await setup();
    const own = 'my goal is on https://app.videdoo.example/app/settings';
    const result = await as.student.mutation(api.messages.send, {
      conversationId: conversation,
      body: own,
    });
    expect(result.blockedContent).toBe(false);
    const { messages } = await as.teacher.query(api.messages.thread, {
      conversationId: conversation,
    });
    expect(messages[0]!.body).toBe(own);
  });

  it('lets contact details through once the first paid lesson is released', async () => {
    const { t, as, ids, conversation } = await setup();
    await t.run(async (ctx) => await markFirstPaidLesson(ctx, ids.student, ids.teacher));
    const body = 'my number is +90 555 123 45 67';
    const result = await as.student.mutation(api.messages.send, {
      conversationId: conversation,
      body,
    });
    expect(result.blockedContent).toBe(false);
    const { messages, contactAllowed } = await as.teacher.query(api.messages.thread, {
      conversationId: conversation,
    });
    expect(contactAllowed).toBe(true);
    expect(messages[0]!.body).toBe(body);
  });
});

describe('blocking and reporting', () => {
  it('a block stops messages both ways and can be lifted', async () => {
    const { as, ids, conversation } = await setup();
    await as.teacher.mutation(api.messages.block, { userId: ids.student });
    for (const who of ['student', 'teacher'] as const) {
      expect(
        await code(
          as[who].mutation(api.messages.send, { conversationId: conversation, body: 'hi' }),
        ),
      ).toBe('BLOCKED');
    }
    const asTeacher = await as.teacher.query(api.messages.thread, { conversationId: conversation });
    expect(asTeacher.blockedByMe).toBe(true);
    const asStudent = await as.student.query(api.messages.thread, { conversationId: conversation });
    expect(asStudent.blockedMe).toBe(true);
    await as.teacher.mutation(api.messages.unblock, { userId: ids.student });
    await as.student.mutation(api.messages.send, {
      conversationId: conversation,
      body: 'hi again',
    });
  });

  it('reports the other person’s message once, and not your own', async () => {
    const { t, as, ids, conversation } = await setup();
    const { messageId } = await as.student.mutation(api.messages.send, {
      conversationId: conversation,
      body: 'rude words',
    });
    expect(
      await code(as.student.mutation(api.messages.reportMessage, { messageId, note: 'x' })),
    ).toBe('FORBIDDEN');
    const first = await as.teacher.mutation(api.messages.reportMessage, {
      messageId,
      note: 'rude',
    });
    const again = await as.teacher.mutation(api.messages.reportMessage, {
      messageId,
      note: 'rude',
    });
    expect(again).toBe(first);
    const rows = await t.run(async (ctx) => await ctx.db.query('reports').collect());
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      reporterId: ids.teacher,
      targetUserId: ids.student,
      context: 'message',
      status: 'open',
    });
    expect(await code(as.other.mutation(api.messages.reportMessage, { messageId, note: '' }))).toBe(
      'NOT_FOUND',
    );
  });
});

describe('notices for a new message', () => {
  it('a run of unread messages makes one bell entry and one scheduled digest', async () => {
    const { as, conversation, scheduledNames } = await setup();
    await as.student.mutation(api.messages.send, { conversationId: conversation, body: 'one' });
    await as.student.mutation(api.messages.send, { conversationId: conversation, body: 'two' });
    const notices = await as.teacher.query(api.notifications.list, {});
    expect(notices.filter((n) => n.kind === 'new_message')).toHaveLength(1);
    expect(notices[0]!.data?.name).toBe('Ela Student');
    expect((await scheduledNames()).filter((n) => n.endsWith('messages:digest'))).toHaveLength(1);
    // After the teacher reads, the next message starts a new run.
    await as.teacher.mutation(api.messages.markRead, { conversationId: conversation });
    await as.student.mutation(api.messages.send, { conversationId: conversation, body: 'three' });
    expect(
      (await as.teacher.query(api.notifications.list, {})).filter((n) => n.kind === 'new_message'),
    ).toHaveLength(2);
  });

  it('the digest e-mails only when the message is still unread', async () => {
    const { t, as, conversation, scheduledNames } = await setup();
    const { messageId } = await as.student.mutation(api.messages.send, {
      conversationId: conversation,
      body: 'one',
    });
    const digests = async () =>
      (await scheduledNames()).filter((n) => n.endsWith('emails:sendMessageDigest')).length;
    await t.mutation(internal.messages.digest, { messageId });
    expect(await digests()).toBe(1);
    await as.teacher.mutation(api.messages.markRead, { conversationId: conversation });
    await t.mutation(internal.messages.digest, { messageId });
    expect(await digests()).toBe(1);
  });
});
