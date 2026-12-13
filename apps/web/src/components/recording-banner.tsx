import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { HOUR_MS } from '@videdoo/shared';
import { useMoney } from '~/lib/use-money';
import { useNow } from '~/lib/use-now';

/** The banner shows from this long before the deadline (plan/07: 12 hours). */
const SHOW_BEFORE_MS = 12 * HOUR_MS;

/**
 * Teacher pages: recordings that still have to be uploaded and are due within 12 hours, or were
 * missed. The desktop app uploads them by itself; this reminds the teacher to keep it running.
 */
export function RecordingBanner() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const now = useNow();
  const rows = useQuery(api.recordings.myPending);
  const shown = (rows ?? []).filter((row) => row.late || row.dueAt - now <= SHOW_BEFORE_MS);
  if (shown.length === 0) return null;
  return (
    <section
      aria-labelledby="recording-banner-title"
      data-testid="recording-banner"
      className="flex flex-col gap-2 rounded-lg border border-primary bg-card p-4"
    >
      <h2 id="recording-banner-title" className="text-base font-semibold">
        {t('recordingBanner.title')}
      </h2>
      <ul className="flex flex-col gap-1 text-sm">
        {shown.map((row) => (
          <li key={row.lessonId} data-late={row.late}>
            <span className={row.late ? 'text-destructive' : undefined}>
              {t(row.late ? 'recordingBanner.missed' : 'recordingBanner.due', {
                name: row.studentName,
                time: money.dateTime(row.dueAt),
              })}
            </span>
            {row.bytesTotal ? (
              <span className="text-muted-foreground">
                {' '}
                {t('recordingBanner.progress', {
                  percent: Math.min(100, Math.floor((row.bytesUploaded / row.bytesTotal) * 100)),
                })}
              </span>
            ) : null}
          </li>
        ))}
      </ul>
      <p className="text-sm text-muted-foreground">{t('recordingBanner.hint')}</p>
    </section>
  );
}
