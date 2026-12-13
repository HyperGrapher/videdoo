import { BufferSource, BufferTarget } from 'mediabunny';
import { describe, expect, it } from 'vitest';
import { fragmentedOpus } from './test-fixtures';
import { joinToFastStart, layoutOf, readTopLevelBoxes, summarizeRecording } from './remux';

const boxesOf = (bytes: Uint8Array) =>
  readTopLevelBoxes(async (at, len) => bytes.slice(at, at + len), bytes.byteLength);

describe('joinToFastStart', () => {
  it('turns a fragmented recording into one fast-start file with the same length', async () => {
    const part = await fragmentedOpus(6);
    expect(layoutOf(await boxesOf(part)).fragmented).toBe(true);

    const target = new BufferTarget();
    const result = await joinToFastStart([new BufferSource(part)], target);
    const file = new Uint8Array(target.buffer!);

    const layout = layoutOf(await boxesOf(file));
    expect(layout).toEqual({ fastStart: true, fragmented: false });
    expect(result.joined).toBe(1);
    expect(result.audio?.packets).toBe(300);
    expect(result.durationSec).toBeCloseTo(6, 1);
    const summary = await summarizeRecording(new BufferSource(file));
    expect(summary.durationSec).toBeCloseTo(6, 1);
    expect(summary.audio).toMatchObject({ codec: 'opus', sampleRate: 48_000, channels: 2 });
    expect(summary.video).toBeNull();
  });

  it('joins parts one after the other and leaves out a part that cannot follow', async () => {
    const [a, b, odd] = await Promise.all([
      fragmentedOpus(4),
      fragmentedOpus(3),
      fragmentedOpus(2, 1),
    ]);
    const target = new BufferTarget();
    const result = await joinToFastStart(
      [new BufferSource(a), new BufferSource(odd), new BufferSource(b)],
      target,
    );
    expect(result.joined).toBe(2);
    expect(result.skipped).toEqual([{ index: 1, reason: 'different codec or size' }]);
    expect(result.durationSec).toBeCloseTo(7, 1);
    const summary = await summarizeRecording(new BufferSource(new Uint8Array(target.buffer!)));
    expect(summary.durationSec).toBeCloseTo(7, 1);
  });

  it('skips a part that is not a recording and fails when nothing is left', async () => {
    const good = await fragmentedOpus(2);
    const ok = await joinToFastStart(
      [new BufferSource(new Uint8Array([1, 2, 3, 4])), new BufferSource(good)],
      new BufferTarget(),
    );
    expect(ok.joined).toBe(1);
    expect(ok.skipped).toHaveLength(1);
    await expect(
      joinToFastStart([new BufferSource(new Uint8Array(20))], new BufferTarget()),
    ).rejects.toThrow('nothing to join');
  });

  it('reads a half-written fragmented file (a crash loses only the last fragment)', async () => {
    const part = await fragmentedOpus(6);
    const cut = part.slice(0, Math.floor(part.byteLength * 0.7));
    const target = new BufferTarget();
    const result = await joinToFastStart([new BufferSource(cut)], target);
    expect(result.durationSec).toBeGreaterThan(2);
    expect(result.durationSec).toBeLessThan(6);
  });
});
