import { useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import { formatZone, useViewerZone } from '~/lib/use-viewer-zone';

/**
 * Under a teacher page's header: when the browser's time zone is not the one the page shows times
 * in (the teaching zone), say so, so nobody reads "09:00" as their own clock.
 */
export function BrowserZoneNote() {
  const { t, i18n } = useTranslation('common');
  const zone = useViewerZone();
  // Null on the server, so the first client render matches it.
  const browser = useSyncExternalStore(
    () => () => undefined,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || null,
    () => null,
  );
  if (!browser || browser === zone) return null;
  return (
    <p className="text-caption text-muted-foreground" data-testid="browser-zone-note">
      {t('zoneNote.differs', {
        zone: formatZone(zone, i18n.language),
        browser: formatZone(browser, i18n.language),
      })}
    </p>
  );
}
