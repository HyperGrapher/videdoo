import { useCallStore } from '@videdoo/media';
import { useTranslation } from 'react-i18next';

/** The numbers behind the quality badge, for support and for checking a call by hand. */
export function ConnectionDetails() {
  const { t } = useTranslation('common');
  const s = useCallStore();
  const none = t('call.details.none');
  const rows: [string, string][] = [
    [t('call.details.link'), t(`call.link.${s.link}`)],
    [t('call.details.rtt'), s.rttMs === null ? none : `${Math.round(s.rttMs)} ms`],
    [t('call.details.loss'), s.lossRatio === null ? none : `${(s.lossRatio * 100).toFixed(1)} %`],
    [t('call.details.framesIn'), String(s.videoFramesDecoded)],
    [t('call.details.audioIn'), String(s.audioPacketsReceived)],
    [t('call.details.channelRtt'), s.channelRttMs === null ? none : `${s.channelRttMs} ms`],
    [t('call.details.messages'), String(s.messagesReceived)],
    [t('call.details.tier'), String(s.videoTier)],
    ...(s.programFrames > 0
      ? ([
          [t('call.details.programFrames'), String(s.programFrames)],
          [t('call.details.programInk'), String(s.programInk)],
        ] as [string, string][])
      : []),
  ];
  return (
    <details className="rounded-lg border p-3 text-sm" data-testid="connection-details">
      <summary className="cursor-pointer font-medium">{t('call.details.title')}</summary>
      <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-4 gap-y-1">
        {rows.map(([name, value]) => (
          <div key={name} className="contents">
            <dt className="text-muted-foreground">{name}</dt>
            <dd data-testid={`detail-${name}`}>{value}</dd>
          </div>
        ))}
      </dl>
    </details>
  );
}
