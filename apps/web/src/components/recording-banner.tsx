import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { AlertTriangleIcon, CloudUploadIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HOUR_MS } from '@videdoo/shared';
import { cn } from '@videdoo/ui/lib/utils';
import { ProgressBar } from '@videdoo/ui/patterns';
import { useMoney } from '~/lib/use-money';
import { useNow } from '~/lib/use-now';
import { useBytes } from './teacher-dashboard';

/** The banner shows from this long before the deadline (plan/07: 12 hours). */
const SHOW_BEFORE_MS = 12 * HOUR_MS;

/**
 * Teacher pages (spec §9.1 "Upload banner"): recordings that still have to be uploaded and are due
 * within 12 hours (warning), or were missed (destructive, with what happens next). The desktop app
 * uploads them by itself; this reminds the teacher to keep it running.
 */
export function RecordingBanner({ className }: { className?: string }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const bytes = useBytes();
  const now = useNow();
  const rows = useQuery(api.recordings.myPending);
  const shown = (rows ?? []).filter((row) => row.late || row.dueAt - now <= SHOW_BEFORE_MS);
  if (shown.length === 0) return null;
  const late = shown.some((row) => row.late);
  const Icon = late ? AlertTriangleIcon : CloudUploadIcon;
  return (
    <section
      aria-labelledby="recording-banner-title"
      data-testid="recording-banner"
      data-tone={late ? 'danger' : 'warning'}
      className={cn(
        'flex gap-3 rounded-xl border p-4',
        late
          ? 'border-destructive/30 bg-destructive-soft text-destructive-soft-foreground'
          : 'border-warning/30 bg-warning-soft text-warning-soft-foreground',
        className,
      )}
    >
      <Icon aria-hidden="true" className="mt-0.5 size-5 shrink-0" />
      <div className="flex min-w-0 flex-1 flex-col gap-2">
        <h2 id="recording-banner-title" className="text-sm font-semibold">
          {t('recordingBanner.title')}
        </h2>
        <ul className="flex flex-col gap-3 text-sm">
          {shown.map((row) => {
            const percent = row.bytesTotal
              ? Math.min(100, Math.floor((row.bytesUploaded / row.bytesTotal) * 100))
              : null;
            return (
              <li key={row.lessonId} data-late={row.late} className="flex flex-col gap-1.5">
                <span>
                  {t(row.late ? 'recordingBanner.missed' : 'recordingBanner.due', {
                    name: row.studentName,
                    time: money.dateTime(row.dueAt),
                  })}
                </span>
                {percent !== null && row.bytesTotal ? (
                  <ProgressBar
                    value={percent}
                    max={100}
                    label={t('recordingBanner.progressLabel', { name: row.studentName })}
                    valueText={t('recordingBanner.progressValue', {
                      percent,
                      done: bytes(row.bytesUploaded),
                      total: bytes(row.bytesTotal),
                    })}
                    tone="warning"
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
        <p className="text-caption opacity-90">{t('recordingBanner.hint')}</p>
      </div>
    </section>
  );
}
