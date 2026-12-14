import { useSyncExternalStore } from 'react';
import { useCurrentUser } from '~/components/current-user';
import { useZoneOverride } from './zone-override';

/**
 * The zone times are shown in: the account's, or the browser's for visitors without one. A visitor
 * first gets UTC, the same on the server and the client, and the browser's zone after mount.
 */
export function useViewerZone(): string {
  const state = useCurrentUser();
  const override = useZoneOverride();
  const browserZone = useSyncExternalStore(
    () => () => undefined,
    () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
    () => 'UTC',
  );
  return override ?? (state.status === 'ready' ? state.user.timeZone : browserZone);
}

/** "Europe/Istanbul (GMT+3)": the zone's name and its offset now, for sentences that name a zone. */
export function formatZone(timeZone: string, locale: string, at = Date.now()): string {
  try {
    const offset =
      new Intl.DateTimeFormat(locale, { timeZone, timeZoneName: 'short' })
        .formatToParts(at)
        .find((part) => part.type === 'timeZoneName')?.value ?? '';
    const name = timeZone.replace(/_/g, ' ');
    // "UTC (UTC)" says the same thing twice.
    return offset && offset !== timeZone ? `${name} (${offset})` : name;
  } catch {
    return timeZone;
  }
}
