import { z } from 'zod';

/** Roles on an account. One account can be both student and teacher (decision 4). */
export const ROLES = ['student', 'teacher', 'admin'] as const;
export type Role = (typeof ROLES)[number];

export const UI_LANGUAGES = ['tr', 'en'] as const;
export type UiLanguage = (typeof UI_LANGUAGES)[number];

export const DISPLAY_CURRENCIES = ['EUR', 'USD', 'TRY'] as const;
export type DisplayCurrency = (typeof DISPLAY_CURRENCIES)[number];

export const THEMES = ['light', 'dark', 'system'] as const;
export type ThemeChoice = (typeof THEMES)[number];

export const USER_STATUSES = ['active', 'suspended'] as const;
export type UserStatus = (typeof USER_STATUSES)[number];

/** Self-rated level in the learning profile (decision G4). */
export const LEARNING_LEVELS = ['A1', 'A2', 'B1', 'B2', 'C1', 'C2', 'unsure'] as const;
export type LearningLevel = (typeof LEARNING_LEVELS)[number];

/**
 * Languages offered in the learning profile. Codes are ISO 639-1; labels come from Intl.DisplayNames.
 * Latin-script languages only: the platform does not offer lessons in other writing systems.
 */
export const LEARNABLE_LANGUAGES = [
  'de',
  'en',
  'es',
  'fr',
  'it',
  'nl',
  'pl',
  'pt',
  'sv',
  'tr',
] as const;
export type LearnableLanguage = (typeof LEARNABLE_LANGUAGES)[number];

export const MAX_LEARNING_ENTRIES = 5;
export const MAX_GOALS_LENGTH = 500;

export const learningEntrySchema = z.object({
  language: z.enum(LEARNABLE_LANGUAGES),
  level: z.enum(LEARNING_LEVELS),
  goals: z.string().trim().max(MAX_GOALS_LENGTH).optional(),
});
export type LearningEntry = z.infer<typeof learningEntrySchema>;

/** The learning profile form: up to five languages, each only once. */
export const learningProfileSchema = z.object({
  learning: z
    .array(learningEntrySchema)
    .max(MAX_LEARNING_ENTRIES)
    .refine((entries) => new Set(entries.map((e) => e.language)).size === entries.length, {
      message: 'duplicate_language',
    }),
});
export type LearningProfileInput = z.infer<typeof learningProfileSchema>;

/** True for an IANA time zone name the runtime knows, e.g. "Europe/Istanbul". */
export function isValidTimeZone(value: string): boolean {
  try {
    new Intl.DateTimeFormat('en', { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

/** Currency shown to a new user until they pick one: Turkish UI gets TRY, others EUR. */
export function defaultCurrencyFor(language: UiLanguage): DisplayCurrency {
  return language === 'tr' ? 'TRY' : 'EUR';
}

export const accountSettingsSchema = z.object({
  uiLanguage: z.enum(UI_LANGUAGES),
  timeZone: z.string().refine(isValidTimeZone, { message: 'invalid_time_zone' }),
  displayCurrency: z.enum(DISPLAY_CURRENCIES),
});
export type AccountSettingsInput = z.infer<typeof accountSettingsSchema>;

/** The longest display name kept. */
export const DISPLAY_NAME_MAX_CHARS = 60;

/**
 * A display name safe to show in pages and in e-mails sent from our domain: no links, e-mail
 * addresses or web addresses (they could be used for phishing), no angle brackets or control
 * characters, spaces collapsed and at most 60 characters. Empty in, empty out: the caller picks a
 * fallback.
 */
export function sanitizeDisplayName(raw: string): string {
  const cleaned = raw
    // oxlint-disable-next-line no-control-regex -- removing control characters is the point
    .replace(/[\u0000-\u001f\u007f<>]/g, ' ')
    .replace(/\b[a-z][a-z0-9+.-]*:\/\/\S*/gi, ' ')
    .replace(/\S+@\S+/g, ' ')
    .replace(/\bwww\.\S*/gi, ' ')
    .replace(/\b[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}\b\S*/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  return [...cleaned].slice(0, DISPLAY_NAME_MAX_CHARS).join('').trim();
}
