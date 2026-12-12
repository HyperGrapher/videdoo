import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { VIDEO_TIERS } from '@videdoo/shared';
import { createServerClock } from './clock';
import { classifyDeviceError, rmsLevel } from './devices';
import { readStats, startQualityMonitor, type CallStats } from './quality';

function report(over: { rtt?: number; received?: number; lost?: number; bitrate?: number } = {}) {
  return [
    {
      type: 'candidate-pair',
      nominated: true,
      state: 'succeeded',
      currentRoundTripTime: over.rtt ?? 0.04,
      availableOutgoingBitrate: over.bitrate ?? 3_000_000,
    },
    {
      type: 'inbound-rtp',
      kind: 'video',
      packetsReceived: over.received ?? 100,
      packetsLost: over.lost ?? 0,
      framesDecoded: 50,
    },
    { type: 'inbound-rtp', kind: 'audio', packetsReceived: 200, packetsLost: 0 },
    { type: 'outbound-rtp', kind: 'video', packetsSent: 999 },
  ];
}

describe('readStats', () => {
  it('reads round trip, bitrate and counters', () => {
    const stats = readStats(report(), null);
    expect(stats.rttMs).toBeCloseTo(40);
    expect(stats.availableBitrate).toBe(3_000_000);
    expect(stats.videoFramesDecoded).toBe(50);
    expect(stats.audioPacketsReceived).toBe(200);
    expect(stats.videoPacketsReceived).toBe(100);
    expect(stats.lossRatio).toBeUndefined();
  });

  it('computes loss over the window since the last sample', () => {
    const first = readStats(report({ received: 100, lost: 0 }), null);
    const second = readStats(report({ received: 180, lost: 20 }), first.totals);
    // video + audio: received 100 + 200 then 180 + 200; lost 0 then 20.
    expect(second.lossRatio).toBeCloseTo(20 / (80 + 20));
  });

  it('reads a real RTCStatsReport, which iterates as [id, stats] pairs', () => {
    const map = new Map(report().map((entry, index) => [`id-${index}`, entry]));
    const stats = readStats(map, null);
    expect(stats.rttMs).toBeCloseTo(40);
    expect(stats.videoFramesDecoded).toBe(50);
  });

  it('copes with an empty report', () => {
    expect(readStats([], null)).toMatchObject({ videoFramesDecoded: 0, rttMs: undefined });
  });
});

describe('quality monitor', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('lowers the tier after three weak samples and raises it after three good ones', async () => {
    let current = report({ rtt: 0.4 });
    const tiers: number[] = [];
    const levels: string[] = [];
    const monitor = startQualityMonitor({
      getStats: async () => current,
      onSample: (_stats: CallStats, level) => levels.push(level),
      onTierChange: (_tier, index) => tiers.push(index),
    });
    await vi.advanceTimersByTimeAsync(6_100);
    expect(tiers).toEqual([1]);
    current = report({ rtt: 0.03 });
    await vi.advanceTimersByTimeAsync(6_100);
    expect(tiers).toEqual([1, 0]);
    expect(levels).toContain('weak');
    expect(levels).toContain('good');
    monitor.stop();
  });

  it('never goes below the floor', async () => {
    const tiers: number[] = [];
    const monitor = startQualityMonitor({
      getStats: async () => report({ rtt: 1 }),
      onSample: () => {},
      onTierChange: (_tier, index) => tiers.push(index),
    });
    await vi.advanceTimersByTimeAsync(60_000);
    expect(Math.max(...tiers)).toBe(VIDEO_TIERS.length - 1);
    monitor.stop();
  });

  it('suggests audio only once, after 20 s of bad', async () => {
    const suggest = vi.fn();
    let current = report({ rtt: 1 });
    const monitor = startQualityMonitor({
      getStats: async () => current,
      onSample: () => {},
      onSuggestAudioOnly: suggest,
    });
    await vi.advanceTimersByTimeAsync(18_000);
    expect(suggest).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(6_000);
    expect(suggest).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(suggest).toHaveBeenCalledTimes(1);
    current = report({ rtt: 0.02 });
    await vi.advanceTimersByTimeAsync(2_100);
    current = report({ rtt: 1 });
    await vi.advanceTimersByTimeAsync(24_000);
    expect(suggest).toHaveBeenCalledTimes(2);
    monitor.stop();
  });

  it('survives a failing getStats', async () => {
    const onSample = vi.fn();
    const monitor = startQualityMonitor({
      getStats: async () => {
        throw new Error('closed');
      },
      onSample,
    });
    await vi.advanceTimersByTimeAsync(5_000);
    expect(onSample).not.toHaveBeenCalled();
    monitor.stop();
  });
});

describe('clock', () => {
  it('follows the server with the offset from the first read', () => {
    let local = 1_000;
    const clock = createServerClock(5_000, () => local, 1_000);
    expect(clock.offsetMs).toBe(4_000);
    expect(clock.now()).toBe(5_000);
    local = 3_500;
    expect(clock.now()).toBe(7_500);
  });
});

describe('devices', () => {
  it('classifies device errors', () => {
    expect(classifyDeviceError({ name: 'NotAllowedError' })).toBe('denied');
    expect(classifyDeviceError({ name: 'NotFoundError' })).toBe('not_found');
    expect(classifyDeviceError({ name: 'NotReadableError' })).toBe('in_use');
    expect(classifyDeviceError({ name: 'TypeError' })).toBe('unsupported');
    expect(classifyDeviceError(new Error('x'))).toBe('unknown');
    expect(classifyDeviceError(null)).toBe('unknown');
  });

  it('measures the level of a block of samples', () => {
    expect(rmsLevel([])).toBe(0);
    expect(rmsLevel([0, 0, 0])).toBe(0);
    expect(rmsLevel([0.5, -0.5, 0.5, -0.5])).toBeCloseTo(0.5);
    expect(rmsLevel([2, 2])).toBe(1);
  });
});
