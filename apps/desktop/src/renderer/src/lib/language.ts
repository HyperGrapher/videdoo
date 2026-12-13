import type { Language } from '@videdoo/i18n';

/** Turkish when the system is set to Turkish, English otherwise (the main process uses the same rule). */
export function systemLanguage(): Language {
  return navigator.language.toLowerCase().startsWith('tr') ? 'tr' : 'en';
}
