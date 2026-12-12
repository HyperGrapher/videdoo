import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

/** Language names in the UI language ("Turkish" / "Türkçe"), from Intl. */
export function useLanguageNames(): (code: string) => string {
  const { i18n } = useTranslation();
  return useMemo(() => {
    const names = new Intl.DisplayNames([i18n.language], { type: 'language' });
    return (code: string) => names.of(code) ?? code;
  }, [i18n.language]);
}
