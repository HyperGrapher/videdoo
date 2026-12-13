// Insertable Streams for MediaStreamTrack (Chromium): not in TypeScript's DOM library yet.
declare class MediaStreamTrackProcessor {
  constructor(init: { track: MediaStreamTrack; maxBufferSize?: number });
  readonly readable: ReadableStream<VideoFrame>;
}
