import {
  BufferTarget,
  EncodedAudioPacketSource,
  EncodedPacket,
  Mp4OutputFormat,
  Output,
} from 'mediabunny';

/** A fragmented MP4 of `seconds` of silence-sized Opus packets (20 ms each), like the recorder writes. */
export async function fragmentedOpus(seconds: number, channels = 2): Promise<Uint8Array> {
  const target = new BufferTarget();
  const output = new Output({
    format: new Mp4OutputFormat({ fastStart: 'fragmented', minimumFragmentDuration: 1 }),
    target,
  });
  const source = new EncodedAudioPacketSource('opus');
  output.addAudioTrack(source);
  await output.start();
  const config = {
    codec: 'opus',
    numberOfChannels: channels,
    sampleRate: 48_000,
    description: new Uint8Array([
      0x4f,
      0x70,
      0x75,
      0x73,
      0x48,
      0x65,
      0x61,
      0x64,
      1,
      channels,
      0,
      0,
      0x80,
      0xbb,
      0,
      0,
      0,
      0,
      0,
    ]),
  };
  // 0xF8 0xFF 0xFE is a valid empty 20 ms Opus frame.
  const frame = new Uint8Array([0xf8, 0xff, 0xfe]);
  for (let i = 0; i < seconds * 50; i += 1) {
    await source.add(
      new EncodedPacket(frame, 'key', i * 0.02, 0.02),
      i === 0 ? { decoderConfig: config } : undefined,
    );
  }
  await output.finalize();
  return new Uint8Array(target.buffer!);
}
