import { describe, expect, it } from 'vitest';
import { isTheme, resolveDark, themeInitScript } from './theme';

describe('theme helpers', () => {
  it('resolves the dark class for each choice', () => {
    expect(resolveDark('dark', false)).toBe(true);
    expect(resolveDark('light', true)).toBe(false);
    expect(resolveDark('system', true)).toBe(true);
    expect(resolveDark('system', false)).toBe(false);
  });

  it('only accepts the three theme names', () => {
    expect(isTheme('system')).toBe(true);
    expect(isTheme('blue')).toBe(false);
    expect(isTheme(null)).toBe(false);
  });

  it('inline script reads the same storage key and toggles the dark class', () => {
    expect(themeInitScript).toContain("localStorage.getItem('videdoo-theme')");
    expect(themeInitScript).toContain("classList.toggle('dark'");
  });
});
