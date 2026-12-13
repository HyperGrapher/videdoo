import {
  LANGUAGE_COOKIE,
  createI18n,
  languageFromCookie,
  supportedLanguages,
  type Language,
} from '@videdoo/i18n';

export const LANGUAGE_STORAGE_KEY = 'videdoo-language';

/**
 * The client's instance. It starts in the language from the cookie, the same one the server used for
 * the first HTML, so hydration matches. The server makes its own instance per request (see Providers).
 */
export const i18n = createI18n(
  (typeof document === 'undefined' ? null : languageFromCookie(document.cookie)) ?? 'en',
);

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
  // The cookie is what lets the server render the page in this language (and <html lang>).
  document.cookie = `${LANGUAGE_COOKIE}=${language}; path=/; max-age=31536000; SameSite=Lax`;
}
