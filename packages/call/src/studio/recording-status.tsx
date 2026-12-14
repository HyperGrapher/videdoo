import { useCallStore } from '@videdoo/media';
import { useRecordingBackend, useRecordingUnsupported } from '../host';
import { formatClock } from '@videdoo/shared';
import { RECORDING } from '@videdoo/shared/desktop-bridge';
import { HardDrive } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';

/** The teacher's own view of the recording: running, saving, saved or broken. */
export function RecordingStatus() {
  const { t } = useTranslation('common');
  const status = useCallStore((s) => s.recordingStatus);
  const failure = useCallStore((s) => s.recordingFailure);
  const startedAt = useCallStore((s) => s.recordingStartedAt);
  const savedSec = useCallStore((s) => s.recordingSavedSec);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (status !== 'recording') return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [status]);

  if (status === 'off') return null;
  const text = (() => {
    switch (status) {
      case 'starting':
        return t('call.studio.recording.starting');
      case 'recording':
        return t('call.studio.recording.running', {
          clock: formatClock(Math.max(0, now - (startedAt ?? now))),
        });
      case 'finalizing':
        return t('call.studio.recording.finalizing');
      case 'saved':
        return t('call.studio.recording.saved', {
          minutes: Math.max(1, Math.round((savedSec ?? 0) / 60)),
        });
      default:
        return t('call.studio.recording.failed', {
          reason: t(`call.studio.recording.errors.${failure ?? 'UNKNOWN'}`, {
            defaultValue: t('call.studio.recording.errors.UNKNOWN'),
          }),
        });
    }
  })();
  return (
    <p
      role={status === 'failed' ? 'alert' : 'status'}
      data-testid="recording-status"
      data-status={status}
      className={status === 'failed' ? 'text-sm text-destructive' : 'text-sm text-muted-foreground'}
    >
      {text}
    </p>
  );
}

/** Before the lesson: warns when the disk where recordings go is nearly full (plan/07). */
export function DiskSpaceNotice() {
  const { t } = useTranslation('common');
  const backend = useRecordingBackend();
  const unsupported = useRecordingUnsupported();
  const [freeBytes, setFreeBytes] = useState<number | null>(null);
  useEffect(() => {
    let cancelled = false;
    void backend
      ?.diskSpace?.()
      .then((space) => {
        if (!cancelled) setFreeBytes(space.freeBytes);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [backend]);
  if (unsupported) {
    return (
      <div
        role="alert"
        data-testid="recording-unsupported"
        className="flex items-start gap-2 rounded-lg border border-destructive/50 p-3 text-sm text-destructive"
      >
        <HardDrive aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
        <p>{t('call.studio.recording.unsupported')}</p>
      </div>
    );
  }
  if (freeBytes === null || freeBytes >= RECORDING.minFreeBytes) return null;
  return (
    <div
      role="alert"
      data-testid="disk-low"
      className="flex items-start gap-2 rounded-lg border border-destructive/50 p-3 text-sm text-destructive"
    >
      <HardDrive aria-hidden="true" className="mt-0.5 size-4 shrink-0" />
      <p>
        {t('call.studio.recording.diskLow', {
          free: (freeBytes / 1e9).toFixed(1),
          needed: (RECORDING.minFreeBytes / 1e9).toFixed(0),
        })}
      </p>
    </div>
  );
}
