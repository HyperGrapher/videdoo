import { useEffect, useRef } from 'react';
import { cn } from '@videdoo/ui/lib/utils';

/** A `<video>` for a stream; `playsInline` so phones do not open it full screen. */
export function VideoTile({
  stream,
  label,
  muted = false,
  mirrored = false,
  className,
  testId,
  children,
}: {
  stream: MediaStream | null;
  label: string;
  muted?: boolean;
  mirrored?: boolean;
  className?: string;
  testId?: string;
  children?: React.ReactNode;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    element.srcObject = stream;
    if (stream) void element.play().catch(() => {});
  }, [stream]);
  return (
    <div className={cn('relative overflow-hidden rounded-2xl bg-muted', className)}>
      {/* Lesson video has no captions: it is a live call. */}
      {/* oxlint-disable-next-line jsx-a11y/media-has-caption */}
      <video
        ref={ref}
        aria-label={label}
        data-testid={testId}
        autoPlay
        playsInline
        muted={muted}
        className={cn('size-full object-cover', mirrored && '-scale-x-100')}
      />
      {children}
    </div>
  );
}
