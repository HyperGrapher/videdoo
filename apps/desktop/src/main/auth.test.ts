import { createHash } from 'node:crypto';
import { describe, expect, it, vi } from 'vitest';
import { AuthService, type AuthBackend, type TokenStore } from './auth';

function memoryStore(initial: string | null = null) {
  let value = initial;
  const store: TokenStore = {
    save: vi.fn(async (secret: string) => {
      value = secret;
      return true;
    }),
    load: vi.fn(async () => value),
    clear: vi.fn(async () => {
      value = null;
    }),
  };
  return { store, get: () => value };
}

function setup(overrides: Partial<AuthBackend> = {}, initial: string | null = null) {
  let now = 1_000_000;
  const opened: string[] = [];
  const memory = memoryStore(initial);
  const backend: AuthBackend = {
    exchange: vi.fn(async () => ({ refreshToken: 'refresh-1', expiresAt: now + 1e9 })),
    token: vi.fn(async () => ({ token: `jwt-${now}`, expiresAt: now + 10 * 60_000 })),
    signOut: vi.fn(async () => undefined),
    ...overrides,
  };
  const auth = new AuthService({
    backend,
    store: memory.store,
    openExternal: async (url) => void opened.push(url),
    webOrigin: 'https://app.example.com',
    deviceName: 'Teo PC',
    now: () => now,
    signInTimeoutMs: 5000,
  });
  return {
    auth,
    backend,
    memory,
    opened,
    advance: (ms: number) => (now += ms),
    /** The challenge and state the browser page received. */
    page: () => new URL(opened.at(-1)!).searchParams,
  };
}

describe('sign-in', () => {
  it('opens the web page with a challenge, and trades the code for a session', async () => {
    const s = setup();
    const signedIn = s.auth.signIn();
    expect(s.auth.status()).toEqual({ signedIn: false, pending: true });
    const params = s.page();
    expect(new URL(s.opened[0]!).pathname).toBe('/desktop/sign-in');

    const handled = await s.auth.handleAuthLink({
      code: 'code-code-code-code-1',
      state: params.get('state')!,
    });
    await signedIn;
    expect(handled).toBe(true);
    expect(s.auth.status()).toEqual({ signedIn: true, pending: false });
    expect(s.memory.get()).toBe('refresh-1');

    // The verifier goes to the server and only its hash went to the browser.
    const call = vi.mocked(s.backend.exchange).mock.calls[0]![0];
    expect(call.code).toBe('code-code-code-code-1');
    expect(call.deviceName).toBe('Teo PC');
    expect(createHash('sha256').update(call.verifier).digest('base64url')).toBe(
      params.get('challenge'),
    );
    expect(s.opened[0]).not.toContain(call.verifier);
  });

  it('ignores a link with the wrong state, and a link when no sign-in waits', async () => {
    const s = setup();
    expect(await s.auth.handleAuthLink({ code: 'c'.repeat(20), state: 's'.repeat(20) })).toBe(
      false,
    );
    const signedIn = s.auth.signIn().catch((error: Error) => error);
    expect(await s.auth.handleAuthLink({ code: 'c'.repeat(20), state: 'other'.repeat(5) })).toBe(
      false,
    );
    expect(s.backend.exchange).not.toHaveBeenCalled();
    expect(s.auth.status().pending).toBe(true);
    // The right link still works afterwards.
    await s.auth.handleAuthLink({ code: 'c'.repeat(20), state: s.page().get('state')! });
    await signedIn;
    expect(s.auth.status().signedIn).toBe(true);
  });

  it('rejects when the server refuses the code, and does not sign in', async () => {
    const s = setup({ exchange: vi.fn(async () => null) });
    const signedIn = s.auth.signIn();
    const failed = expect(signedIn).rejects.toThrow('invalid code');
    await s.auth.handleAuthLink({ code: 'c'.repeat(20), state: s.page().get('state')! });
    await failed;
    expect(s.auth.status()).toEqual({ signedIn: false, pending: false });
    expect(s.memory.store.save).not.toHaveBeenCalled();
  });

  it('a new sign-in replaces the old one, and an unfinished one times out', async () => {
    vi.useFakeTimers();
    try {
      const s = setup();
      const first = s.auth.signIn().catch((error: Error) => error.message);
      const second = s.auth.signIn().catch((error: Error) => error.message);
      expect(await first).toBe('replaced');
      vi.advanceTimersByTime(5001);
      expect(await second).toBe('timeout');
      expect(s.auth.status().pending).toBe(false);
    } finally {
      vi.useRealTimers();
    }
  });
});

describe('tokens', () => {
  it('is signed out without a saved session, and signed in with one', async () => {
    const out = setup();
    await out.auth.init();
    expect(out.auth.status().signedIn).toBe(false);
    expect(await out.auth.getToken()).toBeNull();

    const inn = setup({}, 'saved-refresh');
    await inn.auth.init();
    expect(inn.auth.status().signedIn).toBe(true);
    expect((await inn.auth.getToken())?.token).toMatch(/^jwt-/);
    expect(inn.backend.token).toHaveBeenCalledWith('saved-refresh');
  });

  it('reuses a token until a minute before it runs out, and shares concurrent requests', async () => {
    const s = setup({}, 'saved-refresh');
    await s.auth.init();
    await Promise.all([s.auth.getToken(), s.auth.getToken(), s.auth.getToken()]);
    expect(s.backend.token).toHaveBeenCalledTimes(1);
    s.advance(8 * 60_000);
    await s.auth.getToken();
    expect(s.backend.token).toHaveBeenCalledTimes(1);
    s.advance(90_000); // now less than a minute from the end
    await s.auth.getToken();
    expect(s.backend.token).toHaveBeenCalledTimes(2);
  });

  it('signs out when the server ended the session, but keeps it when the network failed', async () => {
    const down = setup(
      { token: vi.fn(async () => Promise.reject(new Error('network down'))) },
      'saved-refresh',
    );
    await down.auth.init();
    await expect(down.auth.getToken()).rejects.toThrow('network down');
    expect(down.auth.status().signedIn).toBe(true);

    const ended = setup(
      {
        token: vi.fn(async () =>
          Promise.reject(Object.assign(new Error('x'), { data: { code: 'SESSION_ENDED' } })),
        ),
      },
      'saved-refresh',
    );
    await ended.auth.init();
    expect(await ended.auth.getToken()).toBeNull();
    expect(ended.auth.status().signedIn).toBe(false);
    expect(ended.memory.get()).toBeNull();
  });

  it('signs out here even when the server cannot be reached', async () => {
    const s = setup({ signOut: vi.fn(async () => Promise.reject(new Error('offline'))) }, 'r');
    await s.auth.init();
    const changes: boolean[] = [];
    s.auth.onChange((status) => changes.push(status.signedIn));
    await s.auth.signOut();
    expect(s.auth.status().signedIn).toBe(false);
    expect(s.memory.get()).toBeNull();
    expect(changes).toEqual([false]);
  });
});
