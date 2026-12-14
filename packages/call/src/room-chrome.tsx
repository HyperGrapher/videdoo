import { formatClock } from '@videdoo/shared';
import { Volume2, VolumeX, RefreshCw, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Tooltip, TooltipContent, TooltipTrigger } from '@videdoo/ui/components/ui/tooltip';
import { LogoMark } from '@videdoo/ui/app-shell';
import { AnimatePresence, m, useReducedMotion } from '@videdoo/ui/motion';
import { cn } from '@videdoo/ui/lib/utils';

/** The five and one minute marks, in ms (spec §10.2: warning tone at 5 minutes, destructive at 1). */
const WARN_MS = 5 * 60_000;
const URGENT_MS = 60_000;

type Tone = 'neutral' | 'warning' | 'destructive';

/** The tone of the timer pill from the time left; over time is destructive. */
export function timerTone(left: { ms: number; overtime: boolean } | null): Tone {
  if (!left) return 'neutral';
  if (left.overtime || left.ms <= URGENT_MS) return 'destructive';
  if (left.ms <= WARN_MS) return 'warning';
  return 'neutral';
}

const toneClass: Record<Tone, string> = {
  neutral: 'border bg-card text-foreground',
  warning: 'border border-warning bg-warning-soft text-warning-soft-foreground',
  destructive: 'border border-destructive bg-destructive-soft text-destructive-soft-foreground',
};

const qualityDot: Record<string, string> = {
  good: 'bg-success',
  weak: 'bg-warning',
  bad: 'bg-destructive',
};

export interface RoomStripProps {
  title: string;
  /** "Wed 14 Dec, 19:00" or the studio note. */
  subtitle: string;
  studioNote?: string;
  /** Only after joining: the live indicators and controls. */
  live?: {
    recording: boolean;
    quality: 'good' | 'weak' | 'bad';
    left: { ms: number; overtime: boolean } | null;
    soundOn: boolean;
    onSoundToggle: () => void;
    audioOnly: boolean;
    onAudioOnly: () => void;
    onRejoin: () => void;
  };
}

/** The top strip of the room: logo and title, then recording, timer, connection and the two fixes. */
export function RoomStrip({ title, subtitle, studioNote, live }: RoomStripProps) {
  const { t } = useTranslation('common');
  const tone = timerTone(live?.left ?? null);
  return (
    <header className="sticky top-0 z-30 flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-b bg-card px-4 py-2.5">
      <div className="flex min-w-0 items-center gap-3">
        <LogoMark className="size-7" />
        <div className="min-w-0">
          <h1 className="truncate text-base leading-tight font-semibold">{title}</h1>
          {studioNote ? <p className="text-xs text-muted-foreground">{studioNote}</p> : null}
          <p className="text-xs text-muted-foreground">{subtitle}</p>
        </div>
      </div>
      {live ? (
        <div className="flex flex-wrap items-center gap-2">
          {live.recording ? (
            <span className="inline-flex items-center gap-1.5 rounded-full border border-destructive bg-destructive-soft px-2.5 py-1 text-xs font-semibold text-destructive-soft-foreground">
              <span
                aria-hidden="true"
                className="size-2 animate-pulse rounded-full bg-destructive motion-reduce:animate-none"
              />
              {t('call.recording')}
            </span>
          ) : null}
          {live.left ? (
            <span
              data-testid="lesson-timer"
              data-tone={tone}
              className={cn(
                'inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold tabular-nums',
                toneClass[tone],
              )}
            >
              {live.left.overtime
                ? t('call.timer.over', { clock: formatClock(live.left.ms) })
                : t('call.timer.left', { clock: formatClock(live.left.ms) })}
            </span>
          ) : null}
          <span
            data-testid="quality-badge"
            data-level={live.quality}
            className="inline-flex items-center gap-1.5 rounded-full border bg-card px-2.5 py-1 text-xs font-medium"
          >
            <span
              aria-hidden="true"
              className={cn('size-2 rounded-full', qualityDot[live.quality])}
            />
            {t('call.quality.label', { level: t(`call.quality.${live.quality}`) })}
          </span>
          <Button
            type="button"
            variant={live.audioOnly ? 'secondary' : 'outline'}
            size="sm"
            aria-pressed={live.audioOnly}
            data-testid="audio-only"
            onClick={live.onAudioOnly}
          >
            {live.audioOnly ? t('call.controls.audioOnlyOff') : t('call.controls.audioOnly')}
          </Button>
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="rejoin"
            onClick={live.onRejoin}
          >
            <RefreshCw />
            {t('call.controls.rejoin')}
          </Button>
          <Button
            type="button"
            variant="ghost"
            size="icon-sm"
            aria-pressed={live.soundOn}
            aria-label={t(live.soundOn ? 'call.timer.soundOn' : 'call.timer.soundOff')}
            onClick={live.onSoundToggle}
          >
            {live.soundOn ? <Volume2 /> : <VolumeX />}
          </Button>
        </div>
      ) : null}
    </header>
  );
}

/** One banner under the strip: slides down, leaves upward. `testId` goes on the status text. */
export function RoomBanner({
  children,
  tone = 'neutral',
  testId,
  action,
  role = 'status',
}: {
  children: React.ReactNode;
  tone?: Tone;
  testId?: string;
  action?: React.ReactNode;
  role?: 'status' | 'alert';
}) {
  const reduce = useReducedMotion();
  const text =
    role === 'alert' ? (
      <p role="alert" data-testid={testId} className="min-w-0 flex-1 text-sm font-medium">
        {children}
      </p>
    ) : (
      <output data-testid={testId} className="block min-w-0 flex-1 text-sm font-medium">
        {children}
      </output>
    );
  return (
    <m.div
      layout="position"
      initial={reduce ? false : { opacity: 0, y: -10 }}
      animate={{ opacity: 1, y: 0 }}
      exit={reduce ? { opacity: 0 } : { opacity: 0, y: -10 }}
      transition={{ duration: 0.22, ease: [0.22, 1, 0.36, 1] }}
      className={cn(
        'flex flex-wrap items-center justify-between gap-2 rounded-xl px-4 py-2.5',
        tone === 'neutral' ? 'bg-muted' : toneClass[tone],
      )}
    >
      {text}
      {action}
    </m.div>
  );
}

export function RoomBanners({ children }: { children: React.ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <AnimatePresence initial={false}>{children}</AnimatePresence>
    </div>
  );
}

/** A dock button: an icon, a tooltip with the label, and the label for screen readers. */
export function DockButton({
  label,
  icon: Icon,
  onClick,
  pressed,
  active,
  destructive,
  testId,
}: {
  label: string;
  icon: LucideIcon;
  onClick: () => void;
  /** aria-pressed (mute and camera are toggles). */
  pressed?: boolean;
  /** Shown as switched off. */
  active?: boolean;
  destructive?: boolean;
  testId?: string;
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            type="button"
            variant={destructive ? 'destructive' : active ? 'secondary' : 'outline'}
            size="lg"
            aria-pressed={pressed}
            data-testid={testId}
            onClick={onClick}
            className="rounded-xl"
          />
        }
      >
        <Icon />
        <span className="sr-only min-[1100px]:not-sr-only">{label}</span>
      </TooltipTrigger>
      <TooltipContent side="top" className="min-[1100px]:hidden">
        {label}
      </TooltipContent>
    </Tooltip>
  );
}

/** The floating dock at the bottom centre. */
export function Dock({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="pointer-events-none fixed inset-x-0 bottom-4 z-30 flex justify-center px-3">
      <div
        role="toolbar"
        aria-label={label}
        className="pointer-events-auto flex max-w-full flex-wrap items-center justify-center gap-2 rounded-2xl border bg-card p-2 shadow-lg"
      >
        {children}
      </div>
    </div>
  );
}
