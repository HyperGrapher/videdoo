import { convexTest } from 'convex-test';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api } from './_generated/api';
import schema from './schema';
import { LINK_TTL_MS, SESSION_TTL_MS, TOKEN_TTL_S } from './desktopAuth';
import { sha256Base64Url } from './lib/crypto';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

const NOW = Date.parse('2026-12-14T10:00:00Z');
// A PKCE pair: the verifier only the app knows, and its SHA-256 as the challenge.
const VERIFIER = 'v'.repeat(64);

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(NOW);
  vi.stubEnv('CONVEX_CLOUD_URL', 'https://test.convex.cloud');
});
afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

async function setup() {
  const t = convexTest(schema, modules);
  const userId = await t.run((ctx) =>
    ctx.db.insert('users', {
      clerkId: 'user_teacher',
      email: 'teacher@example.test',
      displayName: 'Teo',
      roles: ['student', 'teacher'],
      uiLanguage: 'en',
      timeZone: 'Europe/Istanbul',
      displayCurrency: 'EUR',
      birthDateConfirmed18: true,
      learning: [],
      calendarFeedToken: 'feed-token-0000000000',
      status: 'active',
      createdAt: NOW - 1000,
    }),
  );
  const web = t.withIdentity({ subject: 'user_teacher', issuer: 'https://clerk.test' });
  const challenge = await sha256Base64Url(VERIFIER);
  const link = async () => (await web.mutation(api.desktopAuth.start, { challenge })).code;
  const signIn = async () => {
    const code = await link();
    const result = await t.mutation(api.desktopAuth.exchange, {
      code,
      verifier: VERIFIER,
      deviceName: 'Teo PC',
    });
    if (!result) throw new Error('sign-in failed');
    return result;
  };
  return { t, web, userId, challenge, link, signIn };
}

function claims(jwt: string): Record<string, unknown> {
  const body = jwt.split('.')[1]!.replace(/-/g, '+').replace(/_/g, '/');
  return JSON.parse(atob(body)) as Record<string, unknown>;
}

async function code(promise: Promise<unknown>): Promise<string> {
  try {
    await promise;
    return 'no error';
  } catch (error) {
    return (error as { data?: { code?: string } }).data?.code ?? String(error);
  }
}

describe('desktop sign-in', () => {
  it('trades a code and the verifier for a refresh token, once', async () => {
    const { t, link } = await setup();
    const c = await link();
    const first = await t.mutation(api.desktopAuth.exchange, {
      code: c,
      verifier: VERIFIER,
      deviceName: 'Teo PC',
    });
    expect(first?.refreshToken.length).toBeGreaterThanOrEqual(43);
    expect(first?.expiresAt).toBeGreaterThanOrEqual(NOW + SESSION_TTL_MS);
    expect(first?.expiresAt).toBeLessThan(NOW + SESSION_TTL_MS + 1000);
    // The code is gone: a second use fails.
    expect(
      await t.mutation(api.desktopAuth.exchange, { code: c, verifier: VERIFIER, deviceName: 'x' }),
    ).toBeNull();
  });

  it('stores codes and refresh tokens hashed', async () => {
    const { t, link, signIn } = await setup();
    const c = await link();
    const rows = await t.run((ctx) => ctx.db.query('desktopLinks').collect());
    expect(rows[0]?.codeHash).not.toBe(c);
    const session = await signIn();
    const sessions = await t.run((ctx) => ctx.db.query('desktopSessions').collect());
    expect(sessions[0]?.tokenHash).not.toBe(session.refreshToken);
    expect(JSON.stringify(sessions)).not.toContain(session.refreshToken);
  });

  it('refuses a wrong verifier, an expired code and a code that does not exist', async () => {
    const { t, link } = await setup();
    const c = await link();
    expect(
      await t.mutation(api.desktopAuth.exchange, {
        code: c,
        verifier: 'w'.repeat(64),
        deviceName: 'x',
      }),
    ).toBeNull();
    // The wrong try also used the code up, so even the right verifier fails now.
    expect(
      await t.mutation(api.desktopAuth.exchange, { code: c, verifier: VERIFIER, deviceName: 'x' }),
    ).toBeNull();

    const late = await link();
    vi.setSystemTime(NOW + LINK_TTL_MS + 1000);
    expect(
      await t.mutation(api.desktopAuth.exchange, {
        code: late,
        verifier: VERIFIER,
        deviceName: 'x',
      }),
    ).toBeNull();
    expect(
      await t.mutation(api.desktopAuth.exchange, {
        code: 'nope',
        verifier: VERIFIER,
        deviceName: 'x',
      }),
    ).toBeNull();
  });

  it('start needs a signed-in account and a well-formed challenge, and limits open codes', async () => {
    const { t, web, link } = await setup();
    expect(await code(t.mutation(api.desktopAuth.start, { challenge: 'a'.repeat(43) }))).toBe(
      'UNAUTHENTICATED',
    );
    expect(await code(web.mutation(api.desktopAuth.start, { challenge: 'short' }))).toBe(
      'INVALID_REQUEST',
    );
    for (let i = 0; i < 5; i++) await link();
    expect(await code(link())).toBe('INVALID_REQUEST');
  });

  it('signs a short token for the account that the account functions accept', async () => {
    const { t, signIn } = await setup();
    const { refreshToken } = await signIn();
    const { token, expiresAt } = await t.mutation(api.desktopAuth.token, { refreshToken });
    const body = claims(token);
    expect(body['sub']).toBe('user_teacher');
    expect(body['aud']).toBe('videdoo-desktop');
    expect(body['iss']).toBe('https://test.convex.cloud');
    expect(Number(body['exp']) - Number(body['iat'])).toBe(TOKEN_TTL_S);
    expect(expiresAt).toBeGreaterThanOrEqual(NOW + TOKEN_TTL_S * 1000);
    expect(expiresAt).toBeLessThan(NOW + TOKEN_TTL_S * 1000 + 1000);
  });

  it('refuses tokens after sign-out, after expiry and for a suspended account', async () => {
    const { t, signIn, userId } = await setup();
    const a = await signIn();
    await t.mutation(api.desktopAuth.signOut, { refreshToken: a.refreshToken });
    await t.mutation(api.desktopAuth.signOut, { refreshToken: a.refreshToken }); // twice is fine
    expect(await code(t.mutation(api.desktopAuth.token, { refreshToken: a.refreshToken }))).toBe(
      'SESSION_ENDED',
    );

    const b = await signIn();
    vi.setSystemTime(NOW + SESSION_TTL_MS + 1000);
    expect(await code(t.mutation(api.desktopAuth.token, { refreshToken: b.refreshToken }))).toBe(
      'SESSION_ENDED',
    );

    vi.setSystemTime(NOW);
    const c = await signIn();
    await t.run((ctx) => ctx.db.patch(userId, { status: 'suspended' }));
    expect(await code(t.mutation(api.desktopAuth.token, { refreshToken: c.refreshToken }))).toBe(
      'SESSION_ENDED',
    );
    expect(await code(t.mutation(api.desktopAuth.token, { refreshToken: 'x'.repeat(300) }))).toBe(
      'SESSION_ENDED',
    );
  });

  it('keeps at most 10 devices signed in', async () => {
    const { t, signIn } = await setup();
    for (let i = 0; i < 12; i++) {
      vi.setSystemTime(NOW + i * 1000);
      await signIn();
    }
    const sessions = await t.run((ctx) => ctx.db.query('desktopSessions').collect());
    expect(sessions).toHaveLength(10);
  });
});
