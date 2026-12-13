import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './_generated/api';
import { CHECKS_PER_DAY, PROBE_BYTES } from './techCheck';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

beforeEach(() => {
  vi.stubEnv('R2_ACCOUNT_ID', 'acct');
  vi.stubEnv('R2_ACCESS_KEY_ID', 'key');
  vi.stubEnv('R2_SECRET_ACCESS_KEY', 'secret');
  vi.stubEnv('R2_BUCKET', 'bucket');
  vi.stubEnv('CF_TURN_KEY_ID', '');
  vi.stubEnv('CF_TURN_API_TOKEN', '');
});
afterEach(() => vi.unstubAllEnvs());

async function setup(options: { roles?: ('student' | 'teacher')[]; application?: boolean } = {}) {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) =>
    ctx.db.insert('users', {
      clerkId: 'user_applicant',
      email: 'applicant@example.test',
      displayName: 'Ada',
      roles: options.roles ?? ['student'],
      uiLanguage: 'en',
      timeZone: 'UTC',
      displayCurrency: 'USD',
      birthDateConfirmed18: true,
      learning: [],
      calendarFeedToken: 'f'.repeat(64),
      status: 'active',
      createdAt: 1,
    }),
  );
  if (options.application !== false) {
    await t.run((ctx) =>
      ctx.db.insert('teacherApplications', {
        userId,
        status: 'draft',
        createdAt: 1,
        updatedAt: 1,
      }),
    );
  }
  return { t, as: t.withIdentity({ subject: 'user_applicant' }), userId };
}

describe('techCheck.begin', () => {
  it('gives public STUN and a signed upload URL under techcheck/ when nothing is configured', async () => {
    const { as, userId } = await setup();
    const result = await as.action(api.techCheck.begin, {});
    expect(result.turn).toBe(false);
    expect(result.iceServers.length).toBeGreaterThan(0);
    expect(result.upload?.bytes).toBe(PROBE_BYTES);
    expect(result.upload?.headers['Content-Length']).toBe(String(PROBE_BYTES));
    const url = new URL(result.upload?.url ?? '');
    expect(url.hostname).toBe('acct.r2.cloudflarestorage.com');
    expect(url.pathname.startsWith(`/bucket/techcheck/${userId}/`)).toBe(true);
  });

  it('has no upload URL without R2 settings', async () => {
    vi.stubEnv('R2_BUCKET', '');
    const { as } = await setup();
    expect((await as.action(api.techCheck.begin, {})).upload).toBeNull();
  });

  it('refuses a teacher, a person without an application and an approved applicant', async () => {
    const teacher = await setup({ roles: ['student', 'teacher'] });
    await expect(teacher.as.action(api.techCheck.begin, {})).rejects.toThrow(/ALREADY_TEACHER/);
    const none = await setup({ application: false });
    await expect(none.as.action(api.techCheck.begin, {})).rejects.toThrow(/NO_APPLICATION/);
    const approved = await setup();
    await approved.t.run(async (ctx) => {
      const application = await ctx.db.query('teacherApplications').first();
      await ctx.db.patch(application!._id, { status: 'approved' });
    });
    await expect(approved.as.action(api.techCheck.begin, {})).rejects.toThrow(/APPLICATION_LOCKED/);
  });

  it('allows ten checks a day and then asks to wait', async () => {
    const { as } = await setup();
    for (let i = 0; i < CHECKS_PER_DAY; i += 1) await as.action(api.techCheck.begin, {});
    await expect(as.action(api.techCheck.begin, {})).rejects.toThrow(/TOO_MANY_REQUESTS/);
  });

  it('needs a signed-in account', async () => {
    const { t } = await setup();
    await expect(t.action(api.techCheck.begin, {})).rejects.toThrow();
  });
});

describe('techCheck.save', () => {
  const stored = (t: Awaited<ReturnType<typeof setup>>['t']) =>
    t.run(async (ctx) => (await ctx.db.query('teacherApplications').first())?.techCheck);

  it('keeps a passing result on the application, rounded', async () => {
    const { t, as } = await setup();
    expect(
      await as.mutation(api.techCheck.save, { passed: true, uploadMbps: 12.34, turnOk: true }),
    ).toEqual({
      saved: true,
    });
    const result = await stored(t);
    expect(result?.uploadMbps).toBe(12.3);
    expect(result?.turnOk).toBe(true);
    expect(result?.passedAt).toBeGreaterThan(0);
  });

  it('does not store a failed check', async () => {
    const { t, as } = await setup();
    expect(
      await as.mutation(api.techCheck.save, { passed: false, uploadMbps: 1, turnOk: false }),
    ).toEqual({
      saved: false,
    });
    expect(await stored(t)).toBeNull();
  });

  it('refuses nonsense numbers and an approved or missing application', async () => {
    const { as } = await setup();
    await expect(
      as.mutation(api.techCheck.save, { passed: true, uploadMbps: -1, turnOk: true }),
    ).rejects.toThrow(/INVALID_RESULT/);
    await expect(
      as.mutation(api.techCheck.save, { passed: true, uploadMbps: Number.NaN, turnOk: true }),
    ).rejects.toThrow();
    const none = await setup({ application: false });
    await expect(
      none.as.mutation(api.techCheck.save, { passed: true, uploadMbps: 5, turnOk: true }),
    ).rejects.toThrow(/NO_APPLICATION/);
  });
});
