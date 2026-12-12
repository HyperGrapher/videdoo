import { describe, expect, it } from 'vitest';
import { safeRedirect } from './redirect';

describe('safeRedirect', () => {
  it('keeps same-site paths', () => {
    expect(safeRedirect('/app/settings')).toBe('/app/settings');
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

  it('uses the given fallback', () => {
    expect(safeRedirect(null, '/')).toBe('/');
  });
});
