import { startLevelMeter } from '@videdoo/media';
import { useEffect, useState } from 'react';

/** The microphone level for the device check: a native `meter`. */
export function LevelMeter({ stream, label }: { stream: MediaStream | null; label: string }) {
  const [reading, setReading] = useState<{ stream: MediaStream | null; level: number }>({
    stream: null,
    level: 0,
  });
  useEffect(() => {
    if (!stream) return;
    const meter = startLevelMeter(stream, (level) => setReading({ stream, level }));
    return () => meter.stop();
  }, [stream]);
  const percent = reading.stream === stream ? Math.min(100, Math.round(reading.level * 300)) : 0;
  return (
    <meter
      aria-label={label}
      min={0}
      max={100}
      value={percent}
      data-testid="mic-level"
      className="h-2 w-full appearance-none overflow-hidden rounded-full [&::-moz-meter-bar]:bg-primary [&::-webkit-meter-bar]:h-2 [&::-webkit-meter-bar]:border-0 [&::-webkit-meter-bar]:bg-muted [&::-webkit-meter-even-less-good-value]:bg-primary [&::-webkit-meter-optimum-value]:bg-primary [&::-webkit-meter-suboptimum-value]:bg-primary"
    />
  );
}
