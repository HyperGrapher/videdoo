import type { Language } from '@videdoo/i18n';
import { i18n, isLanguage, storeLanguage } from './i18n';

export const languageOptions = [
  { value: 'tr', label: 'Türkçe' },
  { value: 'en', label: 'English' },
];

/** Switches the UI language now and remembers it on this device. Saving it on the account is the caller's job. */
export function applyLanguage(language: Language) {
  storeLanguage(language);
  void i18n.changeLanguage(language);
}

export { isLanguage };
