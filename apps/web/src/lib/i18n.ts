import { createI18n, supportedLanguages, type Language } from '@videdoo/i18n';

export const LANGUAGE_STORAGE_KEY = 'videdoo-language';

/** One instance for the app. Server and first client render both use 'en'; the saved language is applied after hydration. */
export const i18n = createI18n('en');

export function isLanguage(value: unknown): value is Language {
  return supportedLanguages.includes(value as Language);
}

export function readStoredLanguage(): Language | null {
  try {
    const stored = localStorage.getItem(LANGUAGE_STORAGE_KEY);
    return isLanguage(stored) ? stored : null;
  } catch {
    return null;
  }
}

export function storeLanguage(language: Language) {
  try {
    localStorage.setItem(LANGUAGE_STORAGE_KEY, language);
  } catch {
    // Storage can be blocked; the choice then lasts for this page view only.
  }
}
