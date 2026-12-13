import { describe, expect, it, vi } from 'vitest';
import { buildCsp } from './csp';
import { guardNavigation, isAppUrl, restrictPermissions, isSafeExternalUrl } from './security';

const prod = { rendererFileUrl: 'file:///opt/videdoo/resources/app.asar/out/renderer/index.html' };
const dev = { ...prod, devServerUrl: 'http://localhost:5173' };

describe('isAppUrl', () => {
  it('allows the packaged renderer page only', () => {
    expect(isAppUrl(prod.rendererFileUrl, prod)).toBe(true);
    expect(isAppUrl(`${prod.rendererFileUrl}#studio`, prod)).toBe(true);
    expect(isAppUrl('file:///etc/passwd', prod)).toBe(false);
    expect(isAppUrl('https://example.com/', prod)).toBe(false);
    expect(isAppUrl('http://localhost:5173/', prod)).toBe(false);
  });

  it('allows the dev server origin in dev', () => {
    expect(isAppUrl('http://localhost:5173/anything', dev)).toBe(true);
    expect(isAppUrl('http://localhost:5174/', dev)).toBe(false);
  });

  it('rejects garbage', () => {
    expect(isAppUrl('not a url', prod)).toBe(false);
  });
});

describe('isSafeExternalUrl', () => {
  it('only passes https links to the system browser', () => {
    expect(isSafeExternalUrl('https://videdoo.example/app')).toBe(true);
    expect(isSafeExternalUrl('http://example.com')).toBe(false);
    expect(isSafeExternalUrl('file:///C:/Windows/system32/calc.exe')).toBe(false);
    expect(isSafeExternalUrl('javascript:alert(1)')).toBe(false);
  });
});

describe('buildCsp', () => {
  it('has no inline or eval scripts in production', () => {
    const csp = buildCsp({ dev: false });
    expect(csp).toContain("script-src 'self'");
    expect(csp).not.toMatch(/script-src[^;]*unsafe-/);
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("frame-src 'none'");
    expect(csp).toContain("connect-src 'self'");
  });

  it('allows only the Convex deployment and R2 links for connections', () => {
    const csp = buildCsp({ dev: false, convexUrl: 'https://calm-goose-1.convex.cloud' });
    const connect = csp.split('; ').find((d) => d.startsWith('connect-src'))!;
    expect(connect).toContain('https://calm-goose-1.convex.cloud');
    expect(connect).toContain('wss://calm-goose-1.convex.cloud');
    expect(connect).toContain('https://*.r2.cloudflarestorage.com');
    expect(connect).not.toContain('http:');
    expect(connect).not.toContain('ws:');
  });

  it('allows the error-report host only when a DSN is set, and only over https', () => {
    const dsn = 'https://abc123@o1.ingest.sentry.io/42';
    const connect = (options: Parameters<typeof buildCsp>[0]) =>
      buildCsp(options)
        .split('; ')
        .find((d) => d.startsWith('connect-src'))!;
    expect(connect({ dev: false })).not.toContain('sentry');
    expect(connect({ dev: false, sentryDsn: dsn })).toContain('https://o1.ingest.sentry.io');
    expect(connect({ dev: false, sentryDsn: dsn })).not.toContain('abc123');
    expect(connect({ dev: false, sentryDsn: 'http://abc@o1.ingest.sentry.io/42' })).not.toContain(
      'sentry',
    );
    expect(connect({ dev: true, sentryDsn: dsn })).toContain('https://o1.ingest.sentry.io');
  });

  it('ignores a Convex url that is plain http on another machine', () => {
    const csp = buildCsp({ dev: false, convexUrl: 'http://convex.example.com' });
    expect(csp).not.toContain('convex.example.com');
  });

  it('allows a local Convex backend on this machine (development and e2e)', () => {
    const csp = buildCsp({ dev: false, convexUrl: 'http://127.0.0.1:3210' });
    expect(csp).toContain('http://127.0.0.1:3210');
    expect(csp).toContain('ws://127.0.0.1:3210');
  });

  it('is looser only in dev', () => {
    expect(buildCsp({ dev: true })).toContain("'unsafe-inline'");
  });
});

describe('guardNavigation', () => {
  function setup() {
    const listeners = new Map<string, (event: { preventDefault(): void }, url: string) => void>();
    guardNavigation({ on: (name, listener) => listeners.set(name, listener) }, dev);
    return listeners;
  }

  it('guards both navigation and redirects', () => {
    expect([...setup().keys()].sort()).toEqual(['will-navigate', 'will-redirect']);
  });

  it.each(['will-navigate', 'will-redirect'])(
    '%s: blocks other sites and allows our page',
    (name) => {
      const listener = setup().get(name)!;
      const blocked = { preventDefault: vi.fn() };
      listener(blocked, 'https://evil.example/');
      expect(blocked.preventDefault).toHaveBeenCalledOnce();

      const allowed = { preventDefault: vi.fn() };
      listener(allowed, 'http://localhost:5173/studio');
      expect(allowed.preventDefault).not.toHaveBeenCalled();
    },
  );
});

describe('restrictPermissions', () => {
  function setup() {
    const setPermissionRequestHandler = vi.fn();
    const setPermissionCheckHandler = vi.fn();
    restrictPermissions({ setPermissionRequestHandler, setPermissionCheckHandler }, dev);
    const request = setPermissionRequestHandler.mock.calls[0]![0] as (
      wc: unknown,
      permission: string,
      callback: (granted: boolean) => void,
      details: { requestingUrl: string },
    ) => void;
    const check = setPermissionCheckHandler.mock.calls[0]![0] as (
      wc: unknown,
      permission: string,
      origin: string,
      details: { requestingUrl: string },
    ) => boolean;
    const ask = (permission: string, url: string) => {
      const callback = vi.fn();
      request({ getURL: () => url }, permission, callback, { requestingUrl: url });
      return callback.mock.calls[0]![0] as boolean;
    };
    const has = (permission: string, url: string) =>
      check({ getURL: () => url }, permission, url, { requestingUrl: url });
    return { ask, has };
  }

  it('grants the camera, microphone and screen capture to our own page', () => {
    const { ask, has } = setup();
    expect(ask('media', 'http://localhost:5173/')).toBe(true);
    expect(ask('display-capture', 'http://localhost:5173/')).toBe(true);
    expect(has('media', 'http://localhost:5173/')).toBe(true);
  });

  it('denies everything else, and every permission to other pages', () => {
    const { ask, has } = setup();
    expect(ask('geolocation', 'http://localhost:5173/')).toBe(false);
    expect(ask('notifications', 'http://localhost:5173/')).toBe(false);
    expect(has('clipboard-read', 'http://localhost:5173/')).toBe(false);
    expect(ask('media', 'https://evil.example/')).toBe(false);
    expect(has('media', 'https://evil.example/')).toBe(false);
  });
});
