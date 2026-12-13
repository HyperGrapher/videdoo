/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { api, internal } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const alice = { subject: 'user_alice', email: 'alice@example.com', name: 'Alice Kaya' };
const spammer = {
  subject: 'user_spam',
  email: 'spam@example.com',
  name: 'Free money https://evil.example/x spam@evil.org',
};
const bob = { subject: 'user_bob', email: 'bob@example.com', name: 'Bob' };

function setup() {
  return convexTest(schema, modules);
}

const syncArgs = { uiLanguage: 'en', timeZone: 'Europe/Istanbul', confirmed18: true } as const;

async function errorCode(promise: Promise<unknown>): Promise<unknown> {
  try {
    await promise;
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
  return 'no error';
}

describe('users.syncMe display name', () => {
  it('removes links and addresses from the name, and limits its length', async () => {
    const t = convexTest(schema, modules);
    const user = await t.withIdentity(spammer).mutation(api.users.syncMe, syncArgs);
    expect(user.displayName).toBe('Free money');
    const long = await t
      .withIdentity({ subject: 'user_long', email: 'long@example.com', name: 'x'.repeat(300) })
      .mutation(api.users.syncMe, syncArgs);
    expect(long.displayName).toHaveLength(60);
    const noName = await t
      .withIdentity({ subject: 'user_none', email: 'https://evil.example@x.org', name: ' ' })
      .mutation(api.users.syncMe, syncArgs);
    expect(noName.displayName).not.toMatch(/https?:|@/);
  });
});

describe('users.syncMe', () => {
  it('creates a student on first sign-in with the defaults from the sign-up', async () => {
    const t = setup();
    const user = await t.withIdentity(alice).mutation(api.users.syncMe, {
      uiLanguage: 'tr',
      timeZone: 'Europe/Istanbul',
      confirmed18: true,
    });
    expect(user).toMatchObject({
      email: 'alice@example.com',
      displayName: 'Alice Kaya',
      roles: ['student'],
      uiLanguage: 'tr',
      timeZone: 'Europe/Istanbul',
      displayCurrency: 'TRY',
      birthDateConfirmed18: true,
      learning: [],
      status: 'active',
    });
    const row = await t.run((ctx) => ctx.db.query('users').unique());
    expect(row?.clerkId).toBe('user_alice');
    // The calendar feed secret is 32 random bytes, hex encoded, and never sent to the browser.
    expect(row?.calendarFeedToken).toMatch(/^[0-9a-f]{64}$/);
    expect(user).not.toHaveProperty('calendarFeedToken');
  });

  it('uses EUR for English and falls back to UTC for an unknown time zone', async () => {
    const t = setup();
    const user = await t
      .withIdentity(alice)
      .mutation(api.users.syncMe, { ...syncArgs, timeZone: 'Mars/Base' });
    expect(user.displayCurrency).toBe('EUR');
    expect(user.timeZone).toBe('UTC');
  });

  it('is idempotent and refreshes the e-mail without touching roles or settings', async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, syncArgs);
    await t.run(async (ctx) => {
      const row = await ctx.db.query('users').unique();
      await ctx.db.patch(row!._id, { roles: ['student', 'admin'], uiLanguage: 'tr' });
    });
    const again = await t
      .withIdentity({ ...alice, email: 'alice.new@example.com' })
      .mutation(api.users.syncMe, { ...syncArgs, uiLanguage: 'en' });
    expect(again.email).toBe('alice.new@example.com');
    expect(again.roles).toEqual(['student', 'admin']);
    expect(again.uiLanguage).toBe('tr');
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(1);
  });

  it('refuses to create an account without the 18+ confirmation', async () => {
    const t = setup();
    expect(
      await errorCode(
        t.withIdentity(alice).mutation(api.users.syncMe, { ...syncArgs, confirmed18: false }),
      ),
    ).toBe('ADULT_REQUIRED');
    expect(await t.run((ctx) => ctx.db.query('users').collect())).toHaveLength(0);
  });

  it('records a late confirmation on an existing account', async () => {
    const t = setup();
    await t.run((ctx) =>
      ctx.db.insert('users', {
        clerkId: 'user_alice',
        email: 'alice@example.com',
        displayName: 'Alice',
        roles: ['student'],
        uiLanguage: 'en',
        timeZone: 'UTC',
        displayCurrency: 'EUR',
        birthDateConfirmed18: false,
        learning: [],
        calendarFeedToken: 'x'.repeat(64),
        status: 'active',
        createdAt: 1,
      }),
    );
    const user = await t.withIdentity(alice).mutation(api.users.syncMe, syncArgs);
    expect(user.birthDateConfirmed18).toBe(true);
  });

  it('needs a signed-in identity', async () => {
    const t = setup();
    expect(await errorCode(t.mutation(api.users.syncMe, syncArgs))).toBe('UNAUTHENTICATED');
  });

  it('names the account after the e-mail when Clerk has no name', async () => {
    const t = setup();
    const user = await t
      .withIdentity({ subject: 'user_x', email: 'sam@example.com' })
      .mutation(api.users.syncMe, syncArgs);
    expect(user.displayName).toBe('sam');
  });
});

describe('users.me', () => {
  it('is null when signed out or not synced, and the user once synced', async () => {
    const t = setup();
    expect(await t.query(api.users.me, {})).toBeNull();
    expect(await t.withIdentity(alice).query(api.users.me, {})).toBeNull();
    await t.withIdentity(alice).mutation(api.users.syncMe, syncArgs);
    expect((await t.withIdentity(alice).query(api.users.me, {}))?.email).toBe('alice@example.com');
    expect(await t.withIdentity(bob).query(api.users.me, {})).toBeNull();
  });
});

describe('users.updateSettings', () => {
  it('changes only the given fields and saves the theme on the user', async () => {
    const t = setup();
    const asAlice = t.withIdentity(alice);
    await asAlice.mutation(api.users.syncMe, syncArgs);
    await asAlice.mutation(api.users.updateSettings, { theme: 'dark', uiLanguage: 'tr' });
    await asAlice.mutation(api.users.updateSettings, { displayCurrency: 'USD' });
    const user = await asAlice.query(api.users.me, {});
    expect(user).toMatchObject({
      theme: 'dark',
      uiLanguage: 'tr',
      displayCurrency: 'USD',
      timeZone: 'Europe/Istanbul',
    });
  });

  it('rejects an invalid time zone and signed-out callers', async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, syncArgs);
    expect(
      await errorCode(
        t.withIdentity(alice).mutation(api.users.updateSettings, { timeZone: 'Nope' }),
      ),
    ).toBe('INVALID_TIME_ZONE');
    expect(await errorCode(t.mutation(api.users.updateSettings, { theme: 'dark' }))).toBe(
      'UNAUTHENTICATED',
    );
  });

  it("never changes another user's row", async () => {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, syncArgs);
    await t.withIdentity(bob).mutation(api.users.syncMe, syncArgs);
    await t.withIdentity(bob).mutation(api.users.updateSettings, { theme: 'dark' });
    expect((await t.withIdentity(alice).query(api.users.me, {}))?.theme).toBeUndefined();
  });
});

describe('users.setLearningProfile', () => {
  it('saves entries, trims goals and allows an empty profile', async () => {
    const t = setup();
    const asAlice = t.withIdentity(alice);
    await asAlice.mutation(api.users.syncMe, syncArgs);
    await asAlice.mutation(api.users.setLearningProfile, {
      learning: [
        { language: 'de', level: 'B1', goals: '  Move to Berlin  ' },
        { language: 'en', level: 'unsure', goals: '   ' },
      ],
    });
    expect((await asAlice.query(api.users.me, {}))?.learning).toEqual([
      { language: 'de', level: 'B1', goals: 'Move to Berlin' },
      { language: 'en', level: 'unsure' },
    ]);
    await asAlice.mutation(api.users.setLearningProfile, { learning: [] });
    expect((await asAlice.query(api.users.me, {}))?.learning).toEqual([]);
  });

  it('rejects duplicates, too many entries, long goals and unknown values', async () => {
    const t = setup();
    const asAlice = t.withIdentity(alice);
    await asAlice.mutation(api.users.syncMe, syncArgs);
    const de = { language: 'de', level: 'A1' } as const;
    expect(
      await errorCode(asAlice.mutation(api.users.setLearningProfile, { learning: [de, de] })),
    ).toBe('DUPLICATE_LANGUAGE');
    const many = (['de', 'en', 'es', 'fr', 'it', 'nl'] as const).map((language) => ({
      language,
      level: 'A1' as const,
    }));
    expect(
      await errorCode(asAlice.mutation(api.users.setLearningProfile, { learning: many })),
    ).toBe('TOO_MANY_LANGUAGES');
    expect(
      await errorCode(
        asAlice.mutation(api.users.setLearningProfile, {
          learning: [{ ...de, goals: 'x'.repeat(501) }],
        }),
      ),
    ).toBe('GOALS_TOO_LONG');
    expect(
      await errorCode(
        asAlice.mutation(api.users.setLearningProfile, {
          // @ts-expect-error: not a level
          learning: [{ language: 'de', level: 'D9' }],
        }),
      ),
    ).not.toBe('no error');
  });
});

describe('roles and suspension', () => {
  async function withUser(roles: ('student' | 'teacher' | 'admin')[] = ['student']) {
    const t = setup();
    await t.withIdentity(alice).mutation(api.users.syncMe, syncArgs);
    await t.mutation(internal.devTools.setRoles, { clerkId: 'user_alice', roles });
    return t;
  }

  it('lets an admin through the admin check and keeps students out', async () => {
    const admin = await withUser(['student', 'admin']);
    expect(await admin.withIdentity(alice).query(api.admin.access, {})).toMatchObject({ ok: true });
    const student = await withUser();
    expect(await errorCode(student.withIdentity(alice).query(api.admin.access, {}))).toBe(
      'FORBIDDEN',
    );
  });

  it('checks the teacher role the same way', async () => {
    const teacher = await withUser(['student', 'teacher']);
    expect(await teacher.withIdentity(alice).query(api.teacher.access, {})).toMatchObject({
      ok: true,
    });
    const student = await withUser();
    expect(await errorCode(student.withIdentity(alice).query(api.teacher.access, {}))).toBe(
      'FORBIDDEN',
    );
  });

  it('gives signed-out callers UNAUTHENTICATED and unsynced users NO_ACCOUNT', async () => {
    const t = setup();
    expect(await errorCode(t.query(api.admin.access, {}))).toBe('UNAUTHENTICATED');
    expect(await errorCode(t.withIdentity(bob).query(api.admin.access, {}))).toBe('NO_ACCOUNT');
  });

  it('blocks suspended accounts everywhere', async () => {
    const t = await withUser(['student', 'admin']);
    await t.run(async (ctx) => {
      const row = await ctx.db.query('users').unique();
      await ctx.db.patch(row!._id, { status: 'suspended' });
    });
    expect(await errorCode(t.withIdentity(alice).query(api.admin.access, {}))).toBe('SUSPENDED');
    expect(
      await errorCode(t.withIdentity(alice).mutation(api.users.updateSettings, { theme: 'dark' })),
    ).toBe('SUSPENDED');
  });
});
