import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, internal } from './_generated/api';
import { assertDevTools } from './devTools';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

afterEach(() => vi.unstubAllEnvs());

describe('dev tools guard', () => {
  it('only passes where DEV_TOOLS is "on"', () => {
    expect(() => assertDevTools({ DEV_TOOLS: 'on' })).not.toThrow();
    for (const value of [undefined, '', 'off', 'true', '1', 'ON']) {
      expect(() => assertDevTools({ DEV_TOOLS: value })).toThrow();
    }
  });

  it('every dev function refuses to run when the flag is not set', async () => {
    vi.stubEnv('DEV_TOOLS', '');
    const t = convexTest(schema, modules);
    const calls = [
      t.mutation(internal.devTools.setRoles, { clerkId: 'x', roles: ['admin'] }),
      t.mutation(internal.devTools.deleteUser, { clerkId: 'x' }),
      t.mutation(internal.devTools.seedApplication, { clerkId: 'x' }),
      t.mutation(internal.devTools.createUser, { clerkId: 'x', displayName: 'X' }),
      t.mutation(internal.devTools.desktopLinkFor, { clerkId: 'x', challenge: 'c'.repeat(43) }),
      t.mutation(internal.devTools.createTestLesson, {
        teacherClerkId: 'x',
        studentClerkId: 'y',
      }),
      t.query(internal.devTools.lessonInfo, { lessonId: 'x' }),
      t.mutation(internal.devTools.shiftTestLesson, {
        lessonId: 'x',
        startsInMin: 1,
      }),
      t.mutation(internal.devTools.deleteCampaignsNamed, { name: 'x' }),
      t.mutation(internal.devTools.r2Probe, { name: 'x', size: 1 }),
      t.action(internal.devTools.emailProbe, { to: 'delivered@resend.dev' }),
      t.mutation(internal.devTools.makeTeacher, {
        clerkId: 'x',
        headline: 'x',
        lesson25Cents: 1,
        lesson50Cents: 1,
      }),
    ];
    for (const call of calls) {
      await expect(call).rejects.toThrow(/DISABLED/);
    }
  });
});

describe('deleting a test user', () => {
  it('also removes their conversations, messages, blocks and reports', async () => {
    vi.stubEnv('DEV_TOOLS', 'on');
    const t = convexTest(schema, modules);
    const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;
    const ela = t.withIdentity({ subject: 'user_ela', email: 'a@resend.dev', name: 'Ela' });
    const tara = t.withIdentity({ subject: 'user_tara', email: 'b@resend.dev', name: 'Tara' });
    await ela.mutation(api.users.syncMe, syncArgs);
    await tara.mutation(api.users.syncMe, syncArgs);
    await t.mutation(internal.devTools.makeTeacher, {
      clerkId: 'user_tara',
      headline: 'Friendly Turkish teacher for you',
      lesson25Cents: 1000,
      lesson50Cents: 2000,
    });
    const taraId = (await tara.query(api.users.me, {}))!._id;
    const elaId = (await ela.query(api.users.me, {}))!._id;
    const conversationId = await ela.mutation(api.messages.start, { otherUserId: taraId });
    const { messageId } = await ela.mutation(api.messages.send, { conversationId, body: 'Hello' });
    await tara.mutation(api.messages.block, { userId: elaId });
    await tara.mutation(api.messages.reportMessage, { messageId, note: 'x' });

    await t.mutation(internal.devTools.deleteUser, { clerkId: 'user_ela' });
    const left = await t.run(async (ctx) => ({
      conversations: (await ctx.db.query('conversations').collect()).length,
      messages: (await ctx.db.query('messages').collect()).length,
      blocks: (await ctx.db.query('blocks').collect()).length,
      reports: (await ctx.db.query('reports').collect()).length,
    }));
    expect(left).toEqual({ conversations: 0, messages: 0, blocks: 0, reports: 0 });
  });
});
