import { describe, expect, it } from 'vitest';
import { createI18n, languageFromCookie, resources } from './index';

function keys(obj: object, prefix = ''): string[] {
  return Object.entries(obj).flatMap(([k, v]) =>
    typeof v === 'object' && v !== null ? keys(v, `${prefix}${k}.`) : [`${prefix}${k}`],
  );
}

describe('locales', () => {
  it('tr has exactly the keys of en', () => {
    expect(keys(resources.tr.common).sort()).toEqual(keys(resources.en.common).sort());
  });

  it('translates with the chosen language', () => {
    expect(createI18n('tr').t('nav.wallet')).toBe('Cüzdan');
    expect(createI18n('en').t('nav.wallet')).toBe('Wallet');
  });
});

describe('languageFromCookie', () => {
  it('reads the language from a cookie header', () => {
    expect(languageFromCookie('a=1; videdoo-language=tr; b=2')).toBe('tr');
    expect(languageFromCookie('videdoo-language=en')).toBe('en');
  });

  it('ignores a missing cookie and values that are not a language', () => {
    expect(languageFromCookie(undefined)).toBeNull();
    expect(languageFromCookie('')).toBeNull();
    expect(languageFromCookie('other=tr')).toBeNull();
    expect(languageFromCookie('videdoo-language=de')).toBeNull();
    expect(languageFromCookie('videdoo-language=<script>')).toBeNull();
  });
});
