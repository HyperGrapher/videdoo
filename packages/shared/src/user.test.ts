import { describe, expect, it } from 'vitest';
import {
  accountSettingsSchema,
  defaultCurrencyFor,
  isValidTimeZone,
  learningProfileSchema,
} from './user';

describe('isValidTimeZone', () => {
  it('accepts IANA names and rejects junk', () => {
    expect(isValidTimeZone('Europe/Istanbul')).toBe(true);
    expect(isValidTimeZone('UTC')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
    expect(isValidTimeZone('')).toBe(false);
  });
});

describe('defaultCurrencyFor', () => {
  it('picks TRY for Turkish and EUR otherwise', () => {
    expect(defaultCurrencyFor('tr')).toBe('TRY');
    expect(defaultCurrencyFor('en')).toBe('EUR');
  });
});

describe('learningProfileSchema', () => {
  it('accepts an empty profile (the step is skippable)', () => {
    expect(learningProfileSchema.safeParse({ learning: [] }).success).toBe(true);
  });

  it('accepts languages with a level and optional goals', () => {
    const result = learningProfileSchema.safeParse({
      learning: [
        { language: 'de', level: 'B1', goals: 'Move to Berlin' },
        { language: 'en', level: 'unsure' },
      ],
    });
    expect(result.success).toBe(true);
  });

  it('rejects duplicates, unknown levels and too many entries', () => {
    const entry = { language: 'de', level: 'B1' } as const;
    expect(learningProfileSchema.safeParse({ learning: [entry, entry] }).success).toBe(false);
    expect(
      learningProfileSchema.safeParse({ learning: [{ language: 'de', level: 'D9' }] }).success,
    ).toBe(false);
    const many = ['de', 'en', 'es', 'fr', 'it', 'nl'].map((language) => ({
      language,
      level: 'A1',
    }));
    expect(learningProfileSchema.safeParse({ learning: many }).success).toBe(false);
  });

  it('trims goals and caps their length', () => {
    const long = 'x'.repeat(501);
    expect(
      learningProfileSchema.safeParse({ learning: [{ language: 'de', level: 'A1', goals: long }] })
        .success,
    ).toBe(false);
  });
});

describe('accountSettingsSchema', () => {
  it('validates language, zone and currency together', () => {
    expect(
      accountSettingsSchema.safeParse({
        uiLanguage: 'tr',
        timeZone: 'Europe/Istanbul',
        displayCurrency: 'TRY',
      }).success,
    ).toBe(true);
    expect(
      accountSettingsSchema.safeParse({ uiLanguage: 'de', timeZone: 'UTC', displayCurrency: 'EUR' })
        .success,
    ).toBe(false);
    expect(
      accountSettingsSchema.safeParse({
        uiLanguage: 'en',
        timeZone: 'Nope',
        displayCurrency: 'EUR',
      }).success,
    ).toBe(false);
  });
});
