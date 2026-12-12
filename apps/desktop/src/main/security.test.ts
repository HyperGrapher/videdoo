import { describe, expect, it } from 'vitest';
import { buildCsp } from './csp';
import { isAppUrl, isSafeExternalUrl } from './security';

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

  it('is looser only in dev', () => {
    expect(buildCsp({ dev: true })).toContain("'unsafe-inline'");
  });
});
