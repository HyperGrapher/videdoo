import {
  classifyQuality,
  nextTier,
  VIDEO_TIERS,
  type QualityLevel,
  type QualitySample,
  type VideoTier,
} from '@videdoo/shared';

/**
 * Connection quality from `RTCPeerConnection.getStats()` (plan/05, decision G2): round-trip time,
 * packet loss over the last window and the available outgoing bitrate, plus the counters the
 * connection details show.
 */
export interface StatsTotals {
  packetsReceived: number;
  packetsLost: number;
}

export interface CallStats extends QualitySample {
  videoFramesDecoded: number;
  audioPacketsReceived: number;
  videoPacketsReceived: number;
  totals: StatsTotals;
}

interface StatEntry {
  type?: string;
  kind?: string;
  mediaType?: string;
  state?: string;
  nominated?: boolean;
  currentRoundTripTime?: number;
  availableOutgoingBitrate?: number;
  packetsReceived?: number;
  packetsLost?: number;
  framesDecoded?: number;
}

export function readStats(report: Iterable<unknown>, previous: StatsTotals | null): CallStats {
  let rttMs: number | undefined;
  let availableBitrate: number | undefined;
  let packetsReceived = 0;
  let packetsLost = 0;
  let videoFramesDecoded = 0;
  let audioPacketsReceived = 0;
  let videoPacketsReceived = 0;
  for (const raw of report) {
    // An `RTCStatsReport` iterates as [id, stats] pairs; plain arrays of stats work too.
    const entry = (Array.isArray(raw) ? raw[1] : raw) as StatEntry;
    if (entry.type === 'candidate-pair' && (entry.nominated || entry.state === 'succeeded')) {
      if (typeof entry.currentRoundTripTime === 'number') rttMs = entry.currentRoundTripTime * 1000;
      if (typeof entry.availableOutgoingBitrate === 'number') {
        availableBitrate = entry.availableOutgoingBitrate;
      }
    } else if (entry.type === 'inbound-rtp') {
      const received = entry.packetsReceived ?? 0;
      packetsReceived += received;
      packetsLost += Math.max(0, entry.packetsLost ?? 0);
      const kind = entry.kind ?? entry.mediaType;
      if (kind === 'video') {
        videoFramesDecoded += entry.framesDecoded ?? 0;
        videoPacketsReceived += received;
      } else if (kind === 'audio') {
        audioPacketsReceived += received;
      }
    }
  }
  let lossRatio: number | undefined;
  if (previous) {
    const received = packetsReceived - previous.packetsReceived;
    const lost = packetsLost - previous.packetsLost;
    if (received + lost > 0)
      lossRatio = Math.max(0, lost) / (Math.max(0, received) + Math.max(0, lost));
  }
  return {
    rttMs,
    availableBitrate,
    lossRatio,
    videoFramesDecoded,
    audioPacketsReceived,
    videoPacketsReceived,
    totals: { packetsReceived, packetsLost },
  };
}

export interface QualityMonitorOptions {
  getStats: () => Promise<Iterable<unknown>>;
  onSample: (stats: CallStats, level: QualityLevel, tier: number) => void;
  /** Called when the tier changes; apply it with `applyVideoTier`. */
  onTierChange?: (tier: VideoTier, index: number) => void;
  /** Called once the level has been bad for `suggestAudioOnlyAfterMs`. */
  onSuggestAudioOnly?: () => void;
  intervalMs?: number;
  suggestAudioOnlyAfterMs?: number;
  now?: () => number;
}

/**
 * Samples the connection every 2 s. Three "bad or weak" samples in a row (about 6 s) lower the
 * video tier, three good ones raise it again. A bad level that lasts 20 s suggests audio only.
 * Timers, not requestAnimationFrame: the window is often hidden.
 */
export function startQualityMonitor(options: QualityMonitorOptions): { stop: () => void } {
  const intervalMs = options.intervalMs ?? 2000;
  const suggestAfter = options.suggestAudioOnlyAfterMs ?? 20_000;
  const now = options.now ?? Date.now;
  let totals: StatsTotals | null = null;
  let tier = 0;
  let badSince: number | null = null;
  let suggested = false;
  const recent: QualityLevel[] = [];
  let running = false;

  const tick = async () => {
    if (running) return;
    running = true;
    try {
      const stats = readStats(await options.getStats(), totals);
      totals = stats.totals;
      const level = classifyQuality(stats);
      recent.push(level);
      if (recent.length > 6) recent.shift();
      const next = nextTier(tier, recent);
      if (next !== tier) {
        tier = next;
        recent.length = 0;
        const entry = VIDEO_TIERS[tier];
        if (entry) options.onTierChange?.(entry, tier);
      }
      if (level === 'bad') {
        badSince ??= now();
        if (!suggested && now() - badSince >= suggestAfter) {
          suggested = true;
          options.onSuggestAudioOnly?.();
        }
      } else {
        badSince = null;
        suggested = false;
      }
      options.onSample(stats, level, tier);
    } catch {
      // The connection may be closing; the next tick tries again.
    } finally {
      running = false;
    }
  };
  const timer = setInterval(() => void tick(), intervalMs);
  return { stop: () => clearInterval(timer) };
}

/** Lowers or restores the outgoing video: bitrate first, then size and frame rate (plan/05). */
export async function applyVideoTier(sender: RTCRtpSender, tier: VideoTier): Promise<void> {
  const parameters = sender.getParameters();
  const encodings = parameters.encodings?.length ? parameters.encodings : [{}];
  parameters.encodings = encodings.map((encoding) => ({
    ...encoding,
    maxBitrate: tier.maxBitrate,
    scaleResolutionDownBy: tier.scaleResolutionDownBy,
    maxFramerate: tier.maxFramerate,
  }));
  await sender.setParameters(parameters);
}
