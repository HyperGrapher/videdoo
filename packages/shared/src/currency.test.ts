import { describe, expect, it } from 'vitest';
import {
  DEFAULT_CURRENCY_RATES,
  formatCredits,
  formatCurrency,
  formatInAllCurrencies,
  fromCurrencyMinorUnits,
  toCurrencyMinorUnits,
} from './currency';
import { DISPLAY_CURRENCIES } from './user';

describe('toCurrencyMinorUnits', () => {
  it('uses 1 credit = 1 EUR = 1 USD = 50 TRY', () => {
    expect(toCurrencyMinorUnits(2000, 'EUR')).toBe(2000); // 20.00 EUR
    expect(toCurrencyMinorUnits(2000, 'USD')).toBe(2000);
    expect(toCurrencyMinorUnits(2000, 'TRY')).toBe(100_000); // 1,000.00 TRY
  });

  it('rounds to the nearest minor unit for a fractional rate', () => {
    const rates = { ...DEFAULT_CURRENCY_RATES, USD: 1.0765 };
    expect(toCurrencyMinorUnits(1000, 'USD', rates)).toBe(1077);
    expect(toCurrencyMinorUnits(1, 'USD', rates)).toBe(1);
  });

  it('returns whole numbers and rejects negative input', () => {
    for (const currency of DISPLAY_CURRENCIES) {
      for (let cents = 0; cents < 3000; cents += 7) {
        expect(Number.isInteger(toCurrencyMinorUnits(cents, currency))).toBe(true);
      }
    }
    expect(() => toCurrencyMinorUnits(-1, 'EUR')).toThrow();
  });
});

describe('fromCurrencyMinorUnits', () => {
  it('prices a top-up pack back in credit cents', () => {
    expect(fromCurrencyMinorUnits(50_000, 'TRY')).toBe(1000); // 500 TRY = 10 credits
    expect(fromCurrencyMinorUnits(1000, 'EUR')).toBe(1000);
  });
});

describe('formatting', () => {
  it('shows whole credits without decimals and fractions with two', () => {
    expect(formatCredits(2500, 'en')).toBe('25');
    expect(formatCredits(1250, 'en')).toBe('12.50');
    expect(formatCredits(0, 'en')).toBe('0');
    expect(formatCredits(-2000, 'en')).toBe('-20');
    expect(formatCredits(123_400, 'en')).toBe('1,234');
    expect(formatCredits(123_450, 'tr')).toBe('1.234,50');
  });

  it('formats the display currency in the locale', () => {
    expect(formatCurrency(2000, 'EUR', 'en')).toBe('€20');
    expect(formatCurrency(1250, 'USD', 'en')).toBe('$12.50');
    expect(formatCurrency(2500, 'TRY', 'en')).toBe('₺1,250');
    expect(formatCurrency(2500, 'TRY', 'tr')).toMatch(/₺\s?1\.250/);
    expect(formatCurrency(-2000, 'EUR', 'en')).toBe('-€20');
  });

  it('lists the amount in every currency', () => {
    const text = formatInAllCurrencies(2000, 'en');
    expect(text).toContain('€20');
    expect(text).toContain('$20');
    expect(text).toBe('€20 · $20 · ₺1,000');
    expect(text.split(' · ')).toHaveLength(3);
  });
});
