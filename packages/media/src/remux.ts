import {
  ALL_FORMATS,
  EncodedAudioPacketSource,
  EncodedPacketSink,
  EncodedVideoPacketSource,
  Input,
  Mp4OutputFormat,
  Output,
  type AudioCodec,
  type Source,
  type Target,
  type VideoCodec,
} from 'mediabunny';

/**
 * Joins the fragmented parts a recording wrote (plan/07) into one ordinary MP4 with the `moov`
 * box at the start (fast start), without decoding anything: the encoded packets are copied.
 *
 * This file has no DOM and no Electron import, so the desktop main process (Node) and the tests
 * both run it. Parts are joined in the order given; a part that cannot follow the first one (a
 * different codec or size, or nothing readable in it) is left out and reported.
 */

export interface RecordingSummary {
  durationSec: number;
  video: {
    codec: VideoCodec;
    width: number;
    height: number;
    packets: number;
    /** When the track's last packet ends, in seconds. */
    endSec: number;
  } | null;
  audio: {
    codec: AudioCodec;
    sampleRate: number;
    channels: number;
    packets: number;
    endSec: number;
  } | null;
}

export interface JoinResult extends RecordingSummary {
  /** How many parts went into the file. */
  joined: number;
  /** Indexes (in the order given) of parts left out, with the reason. */
  skipped: { index: number; reason: string }[];
}

interface OpenPart {
  index: number;
  input: Input;
  video: Awaited<ReturnType<Input['getPrimaryVideoTrack']>>;
  audio: Awaited<ReturnType<Input['getPrimaryAudioTrack']>>;
}

async function openPart(source: Source, index: number): Promise<OpenPart | string> {
  const input = new Input({ source, formats: ALL_FORMATS });
  try {
    const [video, audio] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
    ]);
    if (!video && !audio) {
      input.dispose();
      return 'no tracks';
    }
    return { index, input, video, audio };
  } catch (error) {
    input.dispose();
    return error instanceof Error ? error.message : 'unreadable';
  }
}

/** Remuxes `sources` (fragmented or not) into a fast-start MP4 written to `target`. */
export async function joinToFastStart(sources: Source[], target: Target): Promise<JoinResult> {
  const skipped: JoinResult['skipped'] = [];
  const parts: OpenPart[] = [];
  for (const [index, source] of sources.entries()) {
    const part = await openPart(source, index);
    if (typeof part === 'string') {
      skipped.push({ index, reason: part });
      continue;
    }
    const first = parts[0];
    if (first) {
      const sameVideo =
        part.video?.codec === first.video?.codec &&
        part.video?.displayWidth === first.video?.displayWidth &&
        part.video?.displayHeight === first.video?.displayHeight;
      const sameAudio =
        part.audio?.codec === first.audio?.codec &&
        part.audio?.sampleRate === first.audio?.sampleRate &&
        part.audio?.numberOfChannels === first.audio?.numberOfChannels;
      if (!sameVideo || !sameAudio) {
        part.input.dispose();
        skipped.push({ index, reason: 'different codec or size' });
        continue;
      }
    }
    parts.push(part);
  }
  const lead = parts[0];
  if (!lead) throw new Error('nothing to join');

  try {
    // 'reserve' keeps the metadata at the start of the file without holding the media in memory;
    // it needs the packet counts, which are known here.
    const counts = { video: 0, audio: 0 };
    for (const part of parts) {
      if (part.video) counts.video += (await part.video.computePacketStats()).packetCount;
      if (part.audio) counts.audio += (await part.audio.computePacketStats()).packetCount;
    }
    const output = new Output({ format: new Mp4OutputFormat({ fastStart: 'reserve' }), target });
    const videoSource = lead.video ? new EncodedVideoPacketSource(lead.video.codec!) : null;
    const audioSource = lead.audio ? new EncodedAudioPacketSource(lead.audio.codec!) : null;
    if (videoSource) output.addVideoTrack(videoSource, { maximumPacketCount: counts.video });
    if (audioSource) output.addAudioTrack(audioSource, { maximumPacketCount: counts.audio });
    await output.start();

    let offset = 0;
    let firstVideo = true;
    let firstAudio = true;
    for (const part of parts) {
      let partEnd = 0;
      const sinkOf = (track: NonNullable<OpenPart['video']> | NonNullable<OpenPart['audio']>) =>
        new EncodedPacketSink(track);

      if (part.video && videoSource) {
        const config = await part.video.getDecoderConfig();
        for await (const packet of sinkOf(part.video).packets()) {
          const shifted = packet.clone({ timestamp: packet.timestamp + offset });
          await videoSource.add(
            shifted,
            firstVideo && config ? { decoderConfig: config } : undefined,
          );
          firstVideo = false;
          partEnd = Math.max(partEnd, shifted.timestamp + shifted.duration);
        }
      }
      if (part.audio && audioSource) {
        const config = await part.audio.getDecoderConfig();
        for await (const packet of sinkOf(part.audio).packets()) {
          const shifted = packet.clone({ timestamp: packet.timestamp + offset });
          await audioSource.add(
            shifted,
            firstAudio && config ? { decoderConfig: config } : undefined,
          );
          firstAudio = false;
          partEnd = Math.max(partEnd, shifted.timestamp + shifted.duration);
        }
      }
      offset = partEnd;
    }
    await output.finalize();

    return {
      joined: parts.length,
      skipped,
      durationSec: offset,
      video: lead.video
        ? {
            codec: lead.video.codec!,
            width: lead.video.displayWidth,
            height: lead.video.displayHeight,
            packets: counts.video,
            endSec: offset,
          }
        : null,
      audio: lead.audio
        ? {
            codec: lead.audio.codec!,
            sampleRate: lead.audio.sampleRate,
            channels: lead.audio.numberOfChannels,
            packets: counts.audio,
            endSec: offset,
          }
        : null,
    };
  } finally {
    for (const part of parts) part.input.dispose();
  }
}

/** Reads a finished or half-written recording: what is in it and how long it is. */
export async function summarizeRecording(source: Source): Promise<RecordingSummary> {
  const input = new Input({ source, formats: ALL_FORMATS });
  try {
    const [video, audio] = await Promise.all([
      input.getPrimaryVideoTrack(),
      input.getPrimaryAudioTrack(),
    ]);
    const tracks = [video, audio].filter((t): t is NonNullable<typeof t> => t !== null);
    const durationSec = tracks.length ? await input.computeDuration(tracks) : 0;
    return {
      durationSec,
      video: video
        ? {
            codec: video.codec!,
            width: video.displayWidth,
            height: video.displayHeight,
            packets: (await video.computePacketStats()).packetCount,
            endSec: await video.computeDuration(),
          }
        : null,
      audio: audio
        ? {
            codec: audio.codec!,
            sampleRate: audio.sampleRate,
            channels: audio.numberOfChannels,
            packets: (await audio.computePacketStats()).packetCount,
            endSec: await audio.computeDuration(),
          }
        : null,
    };
  } finally {
    input.dispose();
  }
}

export interface BoxInfo {
  type: string;
  start: number;
  size: number;
}

/**
 * The top-level boxes of an MP4, read with `read(position, length)`. Cheap: it only reads headers.
 * A file is "fast start" when `moov` comes before the first `mdat`, and "fragmented" when it has
 * `moof` boxes.
 */
export async function readTopLevelBoxes(
  read: (position: number, length: number) => Promise<Uint8Array>,
  fileSize: number,
): Promise<BoxInfo[]> {
  const boxes: BoxInfo[] = [];
  let position = 0;
  while (position + 8 <= fileSize) {
    const header = await read(position, 16);
    if (header.byteLength < 8) break;
    const view = new DataView(header.buffer, header.byteOffset, header.byteLength);
    let size = view.getUint32(0);
    const type = String.fromCharCode(header[4]!, header[5]!, header[6]!, header[7]!);
    if (size === 1 && header.byteLength >= 16) {
      size = Number(view.getBigUint64(8));
    } else if (size === 0) {
      size = fileSize - position;
    }
    if (size < 8) break;
    boxes.push({ type, start: position, size });
    position += size;
  }
  return boxes;
}

export function layoutOf(boxes: BoxInfo[]): { fastStart: boolean; fragmented: boolean } {
  const moov = boxes.findIndex((b) => b.type === 'moov');
  const mdat = boxes.findIndex((b) => b.type === 'mdat');
  return {
    fastStart: moov !== -1 && (mdat === -1 || moov < mdat),
    fragmented: boxes.some((b) => b.type === 'moof'),
  };
}
