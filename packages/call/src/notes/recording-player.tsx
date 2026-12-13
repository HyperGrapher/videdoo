import { formatClock } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Download, Maximize2, Minimize2, Pause, Play } from 'lucide-react';
import { useEffect, useId, useRef, useState, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';

const SPEEDS = [0.75, 1, 1.25, 1.5, 2] as const;

export interface RecordingPlayerProps {
  url: string;
  downloadUrl: string | null;
  /** The viewer's name, drawn over the picture (a deterrent against sharing, plan/07). */
  viewerName: string;
  /** From the server, for a file that does not report a length of its own. */
  durationSec: number | null;
  /** The chat's time links drive the video through this. */
  videoRef: RefObject<HTMLVideoElement | null>;
  /** Seconds in the video where a chat message was sent; drawn as ticks on the timeline. */
  marks?: number[];
}

/**
 * The recording player. The controls are our own and sit in the same box as the picture, so the
 * viewer's name stays on top when the box goes full screen; the native controls, which would be
 * hidden under it, are off, and so is the browser's own download button. The watermark only
 * discourages: a person who can watch a file can also film the screen.
 */
export function RecordingPlayer({
  url,
  downloadUrl,
  viewerName,
  durationSec,
  videoRef,
  marks = [],
}: RecordingPlayerProps) {
  const { t } = useTranslation('common');
  const boxRef = useRef<HTMLDivElement>(null);
  const seekId = useId();
  const speedId = useId();
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [length, setLength] = useState(durationSec ?? 0);
  const [fullscreen, setFullscreen] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === boxRef.current);
    document.addEventListener('fullscreenchange', onChange);
    return () => document.removeEventListener('fullscreenchange', onChange);
  }, []);

  const video = () => videoRef.current;
  const toggle = () => {
    const el = video();
    if (!el) return;
    if (el.paused) void el.play().catch(() => setFailed(true));
    else el.pause();
  };
  const toggleFullscreen = () => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void boxRef.current?.requestFullscreen?.();
  };

  const shown = Number.isFinite(length) && length > 0 ? length : (durationSec ?? 0);

  return (
    <div className="flex flex-col gap-2" data-testid="recording-player">
      <div
        ref={boxRef}
        className="relative flex flex-col overflow-hidden rounded-lg border bg-card"
      >
        {/* A live lesson has no caption track to offer; the notes and the saved chat are its text. */}
        {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
        <video
          ref={videoRef}
          src={url}
          preload="metadata"
          playsInline
          controlsList="nodownload noremoteplayback"
          disablePictureInPicture
          aria-label={t('record.player.label')}
          className="aspect-video w-full bg-muted object-contain"
          onClick={toggle}
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          onEnded={() => setPlaying(false)}
          onError={() => setFailed(true)}
          onLoadedMetadata={(event) => {
            const total = event.currentTarget.duration;
            if (Number.isFinite(total)) setLength(total);
          }}
          onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
          onContextMenu={(event) => event.preventDefault()}
        />
        <span
          aria-hidden="true"
          data-testid="recording-watermark"
          className="pointer-events-none absolute top-2 right-2 rounded bg-background/60 px-2 py-0.5 text-xs text-foreground/80 select-none"
        >
          {viewerName}
        </span>
        <div className="flex flex-wrap items-center gap-2 border-t bg-card p-2">
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={toggle}
            aria-label={playing ? t('record.player.pause') : t('record.player.play')}
            data-testid="player-toggle"
          >
            {playing ? <Pause aria-hidden="true" /> : <Play aria-hidden="true" />}
          </Button>
          <label htmlFor={seekId} className="sr-only">
            {t('record.player.seek')}
          </label>
          <span className="relative flex min-w-24 flex-1 items-center">
            <input
              id={seekId}
              type="range"
              min={0}
              max={Math.max(1, Math.floor(shown))}
              step={1}
              value={Math.min(Math.floor(position), Math.max(1, Math.floor(shown)))}
              onChange={(event) => {
                const el = video();
                if (el) el.currentTime = Number(event.target.value);
              }}
              aria-valuetext={`${formatClock(position * 1000)} / ${formatClock(shown * 1000)}`}
              className="w-full accent-primary"
              data-testid="player-seek"
            />
            {shown > 0
              ? marks
                  .filter((second) => second >= 0 && second <= shown)
                  .map((second, index) => (
                    <span
                      key={`${second}-${index}`}
                      aria-hidden="true"
                      data-testid="chat-mark"
                      className="pointer-events-none absolute -top-1 h-1.5 w-0.5 -translate-x-1/2 rounded-full bg-brand"
                      style={{ left: `${(second / shown) * 100}%` }}
                    />
                  ))
              : null}
          </span>
          <span className="text-xs text-muted-foreground tabular-nums" data-testid="player-time">
            {formatClock(position * 1000)} / {formatClock(shown * 1000)}
          </span>
          <label htmlFor={speedId} className="sr-only">
            {t('record.player.speed')}
          </label>
          <select
            id={speedId}
            defaultValue="1"
            onChange={(event) => {
              const el = video();
              if (el) el.playbackRate = Number(event.target.value);
            }}
            className="h-8 rounded-md border bg-background px-1 text-sm"
          >
            {SPEEDS.map((speed) => (
              <option key={speed} value={speed}>
                {speed}×
              </option>
            ))}
          </select>
          <Button
            type="button"
            size="icon"
            variant="ghost"
            onClick={toggleFullscreen}
            aria-label={
              fullscreen ? t('record.player.exitFullscreen') : t('record.player.fullscreen')
            }
          >
            {fullscreen ? <Minimize2 aria-hidden="true" /> : <Maximize2 aria-hidden="true" />}
          </Button>
        </div>
      </div>
      {failed ? (
        <p role="alert" className="text-sm text-destructive">
          {t('record.player.failed')}
        </p>
      ) : null}
      {downloadUrl ? (
        <a
          href={downloadUrl}
          download
          className="inline-flex w-fit items-center gap-1 text-sm text-primary underline underline-offset-4"
          data-testid="recording-download"
        >
          <Download aria-hidden="true" className="size-4" />
          {t('record.download')}
        </a>
      ) : null}
    </div>
  );
}
