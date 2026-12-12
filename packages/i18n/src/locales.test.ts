import { describe, expect, it } from 'vitest';
import { createI18n, resources } from './index';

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
