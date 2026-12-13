import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { statusLabelKey, statusTone, type StatusKind } from '@videdoo/ui/lib/status-tone';
import { cn } from '@videdoo/ui/lib/utils';

/**
 * A lesson, request, recording, payout, application or issue status, coloured from the one tone
 * map. `live` gets a pulsing dot (static under reduced motion).
 */
export function StatusBadge({
  kind,
  status,
  label,
  className,
}: {
  kind: StatusKind;
  status: string;
  /** Overrides the default label for the status. */
  label?: React.ReactNode;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const tone = statusTone(kind, status);
  return (
    <Badge variant={tone} data-slot="status-badge" data-tone={tone} className={cn(className)}>
      {tone === 'live' ? <LiveDot /> : null}
      {label ?? t(statusLabelKey(kind, status))}
    </Badge>
  );
}

/** The soft-pulsing dot for REC, live now and presence (spec §4.3). Decorative. */
export function LiveDot({ className }: { className?: string }) {
  return (
    <span aria-hidden="true" className={cn('relative inline-flex size-1.5', className)}>
      <span className="absolute inset-0 animate-ping rounded-full bg-live opacity-60 [animation-duration:1.6s] motion-reduce:hidden" />
      <span className="relative inline-flex size-1.5 rounded-full bg-live" />
    </span>
  );
}
