import { describe, expect, it } from 'vitest';
import { createMockBridge } from './mock-bridge';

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
});
