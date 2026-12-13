import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const account = (n: number) => ({
  clerkId: `seed_teacher_${n}`,
  email: `seed_teacher_${n}@demo.videdoo.test`,
  displayName: `Demo Teacher ${n}`,
  timeZone: 'Europe/Berlin',
  uiLanguage: 'en' as const,
  createdAt: Date.now() - 30 * 24 * 60 * 60 * 1000,
});

const teacher = (n: number) => ({
  ...account(n),
  type: 'community' as const,
  teachingLanguages: [{ code: 'de' as const, level: 'native' as const }],
  spokenLanguages: [{ code: 'en' as const, level: 'C1' as const }],
  headline: 'Relaxed German conversation practice',
  about: 'word '.repeat(70).trim(),
  specialties: ['conversation' as const],
  photoKey: `seed/avatars/seed_teacher_${n}.svg`,
  introVideoKey: 'seed/intro-placeholder.mp4',
  minNoticeMinutes: 120,
  bufferMinutes: 10,
  instantBooking: false,
  prices: { lesson25: 800, lesson50: 1500 },
  packageDiscounts: { pack5: 5 },
  offersTrial: false,
  stats: {
    lessonsTaught: 0,
    students: 0,
    ratingAvg: 0,
    ratingCount: 0,
    attendanceRate: 0,
    cancellationRate: 0,
    onTimeUploadRate: 0,
    responseMinutesMedian: 0,
  },
  rules: [{ weekday: 1, startMinute: 540, endMinute: 780 }],
});

describe('demo data', () => {
  it('can be created twice without duplicates, shows in search, and is removed again', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.upsertTeacher, teacher(1));
    await t.mutation(internal.seed.upsertTeacher, teacher(1));
    await t.mutation(internal.seed.upsertStudent, {
      ...account(2),
      clerkId: 'seed_student_1',
      learning: [{ language: 'de', level: 'A2', goals: 'Travel' }],
      credits: 25,
    });
    await t.mutation(internal.seed.upsertStudent, {
      ...account(2),
      clerkId: 'seed_student_1',
      learning: [{ language: 'de', level: 'A2', goals: 'Travel' }],
      credits: 25,
    });
    await t.mutation(internal.seed.upsertCampaign, {
      rates: { trial: 0, single: 1500, pack5: 1400, pack10: 1300, pack15: 1200, pack20: 1200 },
    });

    const found = await t.query(api.teachers.search, {});
    expect(found.total).toBe(1);
    expect(found.items[0]?.displayName).toBe('Demo Teacher 1');
    // The wallet was topped up once and the books balance.
    const report = await t.run(async (ctx) => {
      const { checkLedgerIntegrity } = await import('./lib/ledger');
      return await checkLedgerIntegrity(ctx);
    });
    expect(report.unbalancedTransactions).toEqual([]);
    expect(report.wrongBalances).toEqual([]);
    expect(report.transactions).toBe(1);

    const ids = await t.mutation(internal.seed.demoAccounts, {});
    expect(ids.sort()).toEqual(['seed_student_1', 'seed_teacher_1']);
    for (const clerkId of ids) await t.mutation(internal.devTools.deleteUser, { clerkId });
    expect(await t.mutation(internal.seed.removeCampaign, {})).toBe(1);
    expect((await t.query(api.teachers.search, {})).total).toBe(0);
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toEqual([]);
  });

  it('only creates accounts with a seed_ id or a Clerk user_ id', async () => {
    const t = convexTest(schema, modules);
    await expect(
      t.mutation(internal.seed.upsertTeacher, { ...teacher(1), clerkId: 'someone_else' }),
    ).rejects.toThrow(/seed_/);
  });

  it('fills an account that can be signed into (a Clerk id) and clear leaves it to the script', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.upsertStudent, {
      ...account(3),
      clerkId: 'user_clerk123',
      learning: [],
      credits: 50,
    });
    await t.mutation(internal.devTools.setRoles, {
      clerkId: 'user_clerk123',
      roles: ['student', 'admin'],
    });
    const user = await t.run((ctx) => ctx.db.query('users').collect());
    expect(user).toHaveLength(1);
    expect(user[0]?.roles).toEqual(['student', 'admin']);
    expect(user[0]?.birthDateConfirmed18).toBe(true);
    // demoAccounts lists only seed_ accounts, so `pnpm seed:clear` does not touch real logins.
    expect(await t.mutation(internal.seed.demoAccounts, {})).toEqual([]);
  });
});
