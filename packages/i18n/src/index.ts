import i18next, { type i18n } from 'i18next';
import { initReactI18next } from 'react-i18next';
import enCommon from './locales/en/common.json';
import trCommon from './locales/tr/common.json';

export const resources = {
  en: { common: enCommon },
  tr: { common: trCommon },
} as const;

export const supportedLanguages = ['en', 'tr'] as const;
export type Language = (typeof supportedLanguages)[number];

/** Creates an i18next instance with the shared message files. Call once per app (or per test). */
export function createI18n(language: Language = 'en'): i18n {
  const instance = i18next.createInstance();
  void instance.use(initReactI18next).init({
    resources,
    lng: language,
    fallbackLng: 'en',
    defaultNS: 'common',
    interpolation: { escapeValue: false },
    initAsync: false,
  });
  return instance;
}

/** Cookie that carries the chosen language to the server, so the first HTML is in that language. */
export const LANGUAGE_COOKIE = 'videdoo-language';

/** The language in a `Cookie` header (or `document.cookie`), or null when it is missing or unknown. */
export function languageFromCookie(cookieHeader: string | null | undefined): Language | null {
  if (!cookieHeader) return null;
  for (const part of cookieHeader.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name !== LANGUAGE_COOKIE) continue;
    const value = rest.join('=').trim();
    return (supportedLanguages as readonly string[]).includes(value) ? (value as Language) : null;
  }
  return null;
}
