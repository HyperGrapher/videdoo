import { describe, expect, it } from 'vitest';
import { isLanguage } from './i18n';

describe('isLanguage', () => {
  it('accepts the launch languages only', () => {
    expect(isLanguage('tr')).toBe(true);
    expect(isLanguage('en')).toBe(true);
    expect(isLanguage('de')).toBe(false);
    expect(isLanguage(undefined)).toBe(false);
  });
});
