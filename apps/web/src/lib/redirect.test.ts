import { describe, expect, it } from 'vitest';
import { safeRedirect } from './redirect';

describe('safeRedirect', () => {
  it('keeps same-site paths', () => {
    expect(safeRedirect('/app/settings')).toBe('/app/settings');
    expect(safeRedirect('/app/wallet?added=10')).toBe('/app/wallet?added=10');
    expect(safeRedirect('/teach?x=1')).toBe('/teach?x=1');
  });

  it('rejects other sites and non-strings', () => {
    expect(safeRedirect('https://evil.example')).toBe('/app');
    expect(safeRedirect('//evil.example')).toBe('/app');
    expect(safeRedirect('/\\evil.example')).toBe('/app');
    expect(safeRedirect('javascript:alert(1)')).toBe('/app');
    expect(safeRedirect(undefined)).toBe('/app');
    expect(safeRedirect(42)).toBe('/app');
  });

  it('rejects whitespace and control characters that browsers strip', () => {
    expect(safeRedirect('/\t/evil.com')).toBe('/app');
    expect(safeRedirect('/\n/evil.com')).toBe('/app');
    expect(safeRedirect('/\r/evil.com')).toBe('/app');
    expect(safeRedirect('/app settings')).toBe('/app');
    expect(safeRedirect('/\u0000/evil.com')).toBe('/app');
  });

  it('uses the given fallback', () => {
    expect(safeRedirect(null, '/')).toBe('/');
  });
});
