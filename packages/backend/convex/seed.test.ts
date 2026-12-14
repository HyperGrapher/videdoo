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

  it('adds a backdated lesson, money and review history once, balanced, and clears with the users', async () => {
    const t = convexTest(schema, modules);
    await t.mutation(internal.seed.upsertTeacher, teacher(1));
    await t.mutation(internal.seed.upsertTeacher, teacher(2)); // stays like a new registration
    await t.mutation(internal.seed.upsertStudent, {
      ...account(3),
      clerkId: 'seed_student_1',
      learning: [],
      credits: 25,
    });
    const day = 24 * 60 * 60 * 1000;
    const hour = Math.round(Date.now() / 3.6e6) * 3.6e6;
    const args = {
      teacherClerkId: 'seed_teacher_1',
      studentClerkId: 'seed_student_1',
      lessons: [
        {
          outcome: 'completed' as const,
          startsAt: hour - 9 * day,
          durationMin: 50 as const,
          stars: 5,
        },
        { outcome: 'completed' as const, startsAt: hour - 5 * day, durationMin: 25 as const },
        { outcome: 'cancelled' as const, startsAt: hour - 2 * day, durationMin: 25 as const },
        { outcome: 'upcoming' as const, startsAt: hour + 3 * day, durationMin: 50 as const },
      ],
      review: { stars: 5, body: 'Patient and well prepared.' },
    };
    expect(await t.mutation(internal.seed.upsertHistory, args)).toBe(4);
    expect(await t.mutation(internal.seed.upsertHistory, args)).toBe(0);

    const found = await t.query(api.teachers.search, {});
    const first = found.items.find((item) => item.displayName === 'Demo Teacher 1');
    expect(first?.stats.ratingCount).toBe(1);
    const report = await t.run(async (ctx) => {
      const { checkLedgerIntegrity } = await import('./lib/ledger');
      return await checkLedgerIntegrity(ctx);
    });
    expect(report.unbalancedTransactions).toEqual([]);
    expect(report.wrongBalances).toEqual([]);
    const lessons = await t.run((ctx) => ctx.db.query('lessons').collect());
    expect(lessons.map((l) => l.status).sort()).toEqual([
      'cancelled_by_student',
      'completed',
      'completed',
      'confirmed',
    ]);
    const times = (await t.run((ctx) => ctx.db.query('ledgerTransactions').collect())).map(
      (row) => row.createdAt,
    );
    expect(Math.min(...times)).toBeLessThan(Date.now() - 9 * day);
    expect(await t.query(api.reviews.distribution, { teacherId: first!.userId })).toMatchObject({
      total: 1,
    });

    for (const clerkId of ['seed_teacher_1', 'seed_student_1']) {
      await t.mutation(internal.devTools.deleteUser, { clerkId });
    }
    expect(await t.run((ctx) => ctx.db.query('lessons').collect())).toEqual([]);
    expect(await t.run((ctx) => ctx.db.query('reviews').collect())).toEqual([]);
  });
});
