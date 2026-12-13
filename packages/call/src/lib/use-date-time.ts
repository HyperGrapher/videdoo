import { api } from '@videdoo/backend/api';
import { formatDateTime } from '@videdoo/shared';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';

/** Formats a UTC time in the signed-in user's time zone and the UI language. */
export function useDateTime(): (utcMs: number) => string {
  const { i18n } = useTranslation('common');
  const me = useQuery(api.users.me);
  const timeZone = me?.timeZone ?? 'UTC';
  return (utcMs) => formatDateTime(utcMs, timeZone, i18n.language);
}
