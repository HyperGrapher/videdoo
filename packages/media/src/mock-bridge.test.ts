import { describe, expect, it } from 'vitest';
import { createMemoryRecording, createMockBridge } from './mock-bridge';
import { layoutOf, readTopLevelBoxes } from './remux';
import { fragmentedOpus } from './test-fixtures';

describe('createMockBridge', () => {
  it('reports a mock version', async () => {
    await expect(createMockBridge().version()).resolves.toEqual({
      version: '0.0.0-mock',
      platform: 'browser',
    });
  });

  it('lets a test override a call', async () => {
    const bridge = createMockBridge({ version: async () => ({ version: '9', platform: 'win32' }) });
    expect((await bridge.version()).version).toBe('9');
  });

  it('keeps a recording in memory and finalizes it into a fast-start file', async () => {
    const { api, files } = createMemoryRecording();
    const handle = await api.open('lesson1');
    const bytes = await fragmentedOpus(4);
    const half = Math.floor(bytes.byteLength / 2);
    await api.writeChunk(handle, bytes.subarray(0, half), 0);
    // Pieces come in order: a hole is refused.
    await expect(api.writeChunk(handle, bytes.subarray(half), half + 5)).rejects.toThrow();
    await api.writeChunk(handle, bytes.subarray(half), half);

    const result = await api.finalize(handle);
    expect(result.durationSec).toBeCloseTo(4, 1);
    const file = files.get('lesson1')!;
    expect(result.bytes).toBe(file.byteLength);
    const boxes = await readTopLevelBoxes(
      async (at, len) => file.slice(at, at + len),
      file.byteLength,
    );
    expect(layoutOf(boxes)).toEqual({ fastStart: true, fragmented: false });
  });
});
