import {
  AudioSample,
  AudioSampleSource,
  Mp4OutputFormat,
  Output,
  StreamTarget,
  VideoSample,
  VideoSampleSource,
  getFirstEncodableAudioCodec,
  getFirstEncodableVideoCodec,
  type AudioCodec,
  type VideoCodec,
} from 'mediabunny';
import type { FromRecorderWorker, RecorderConfig, ToRecorderWorker } from './recorder-protocol';

// Encoding and muxing run here, off the page's thread and driven by the streams, not by
// requestAnimationFrame: a hidden or minimised studio window keeps recording (plan/07).

interface WorkerScope {
  onmessage: ((event: MessageEvent<ToRecorderWorker>) => void) | null;
  postMessage(message: FromRecorderWorker, transfer?: Transferable[]): void;
}
// Typed by hand: the "webworker" lib would redefine browser globals for the whole package.
const scope = self as unknown as WorkerScope;

// H.264 first (plan/07), then VP9/AV1 where the machine has no H.264 encoder; AAC, then Opus.
const VIDEO_CODECS: VideoCodec[] = ['avc', 'vp9', 'av1'];
const AUDIO_CODECS: AudioCodec[] = ['aac', 'opus'];

let started = false;
let stopping = false;
let nextChunk = 1;
const pendingWrites = new Map<number, { resolve: () => void; reject: (error: Error) => void }>();
const readers: ReadableStreamDefaultReader<VideoFrame | AudioData>[] = [];
let finish: (() => Promise<void>) | null = null;
let bytesWritten = 0;

function fail(error: unknown): void {
  scope.postMessage({
    type: 'error',
    message: error instanceof Error ? error.message : String(error),
  });
}

async function start(
  videoStream: ReadableStream<VideoFrame>,
  audioStream: ReadableStream<AudioData> | null,
  config: RecorderConfig,
): Promise<void> {
  const videoCodec = await getFirstEncodableVideoCodec(VIDEO_CODECS, {
    width: config.width,
    height: config.height,
    bitrate: config.videoBitrate,
    frameRate: config.fps,
  });
  if (!videoCodec) throw new Error('NO_VIDEO_ENCODER');
  const audioCodec = audioStream
    ? await getFirstEncodableAudioCodec(AUDIO_CODECS, {
        numberOfChannels: 2,
        sampleRate: 48_000,
        bitrate: config.audioBitrate,
      })
    : null;
  if (audioStream && !audioCodec) throw new Error('NO_AUDIO_ENCODER');

  // Pieces go to the page one at a time; the next is not made until the page says it is on disk,
  // so a slow disk slows the encoder instead of filling memory.
  const writable = new WritableStream<{ type: 'write'; data: Uint8Array<ArrayBuffer>; position: number }>(
    {
      write: (chunk) =>
        new Promise<void>((resolve, reject) => {
          const id = nextChunk++;
          bytesWritten = Math.max(bytesWritten, chunk.position + chunk.data.byteLength);
          pendingWrites.set(id, { resolve, reject });
          scope.postMessage({ type: 'chunk', id, data: chunk.data, position: chunk.position }, [
            chunk.data.buffer,
          ]);
        }),
    },
  );
  const output = new Output({
    format: new Mp4OutputFormat({
      fastStart: 'fragmented',
      minimumFragmentDuration: config.fragmentSec,
    }),
    target: new StreamTarget(writable),
  });
  const videoSource = new VideoSampleSource({
    codec: videoCodec,
    bitrate: config.videoBitrate,
    keyFrameInterval: config.keyFrameIntervalSec,
  });
  output.addVideoTrack(videoSource, { frameRate: config.fps });
  const audioSource = audioCodec
    ? new AudioSampleSource({ codec: audioCodec, bitrate: config.audioBitrate })
    : null;
  if (audioSource) output.addAudioTrack(audioSource);
  await output.start();
  started = true;
  scope.postMessage({ type: 'started', videoCodec, audioCodec });

  // Time zero is the first frame of whichever track delivers first. Each track keeps its own
  // clock after that, offset by when its first frame arrived, so the two stay in step even
  // where the browser's clocks for video and audio do not share an origin.
  let zero: number | null = null;
  let firstFrameAt: number | null = null;
  let endSec = 0;
  const arrival = (): number => {
    const now = performance.now();
    if (zero === null) {
      zero = now;
      firstFrameAt = Date.now();
      scope.postMessage({ type: 'first-frame', at: firstFrameAt });
    }
    return (now - zero) / 1000;
  };

  const pumps: Promise<void>[] = [];
  const videoReader = videoStream.getReader();
  readers.push(videoReader);
  pumps.push(
    (async () => {
      let base: { ts: number; offset: number } | null = null;
      for (;;) {
        const { value: frame, done } = await videoReader.read();
        if (done) break;
        if (stopping) {
          frame.close();
          break;
        }
        if (!base) base = { ts: frame.timestamp, offset: arrival() };
        const timestamp = Math.max(0, base.offset + (frame.timestamp - base.ts) / 1e6);
        const duration = frame.duration ? frame.duration / 1e6 : 1 / config.fps;
        const sample = new VideoSample(frame, { timestamp, duration });
        try {
          await videoSource.add(sample);
          endSec = Math.max(endSec, timestamp + duration);
        } finally {
          sample.close();
          frame.close();
        }
      }
    })(),
  );
  if (audioStream && audioSource) {
    const audioReader = audioStream.getReader();
    readers.push(audioReader);
    pumps.push(
      (async () => {
        let base: { ts: number; offset: number } | null = null;
        for (;;) {
          const { value: data, done } = await audioReader.read();
          if (done) break;
          if (stopping) {
            data.close();
            break;
          }
          if (!base) base = { ts: data.timestamp, offset: arrival() };
          const sample = new AudioSample(data);
          sample.setTimestamp(Math.max(0, base.offset + (data.timestamp - base.ts) / 1e6));
          try {
            await audioSource.add(sample);
            endSec = Math.max(endSec, sample.timestamp + sample.duration);
          } finally {
            sample.close();
            data.close();
          }
        }
      })(),
    );
  }

  finish = async () => {
    stopping = true;
    await Promise.allSettled(readers.map((reader) => reader.cancel()));
    await Promise.allSettled(pumps);
    await output.finalize();
    scope.postMessage({ type: 'stopped', durationSec: endSec, bytes: bytesWritten });
  };
  // A failing pump (the encoder broke, the page could not write) ends the recording with an error.
  for (const pump of pumps) pump.catch(fail);
}

scope.onmessage = (event) => {
  const message = event.data;
  if (message.type === 'start') {
    if (started) return;
    start(message.video, message.audio, message.config).catch(fail);
  } else if (message.type === 'ack') {
    const pending = pendingWrites.get(message.id);
    pendingWrites.delete(message.id);
    if (message.ok) pending?.resolve();
    else pending?.reject(new Error('WRITE_FAILED'));
  } else if (message.type === 'stop') {
    if (!finish) {
      scope.postMessage({ type: 'stopped', durationSec: 0, bytes: 0 });
      return;
    }
    finish().catch(fail);
  }
};
