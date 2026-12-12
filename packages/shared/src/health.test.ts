import { describe, expect, it } from 'vitest';
import { healthPingSchema } from './health';

describe('healthPingSchema', () => {
  it('accepts a valid ping', () => {
    expect(healthPingSchema.parse({ ok: true, service: 'videdoo', time: 1 })).toEqual({
      ok: true,
      service: 'videdoo',
      time: 1,
    });
  });

  it('rejects a wrong service name', () => {
    expect(healthPingSchema.safeParse({ ok: true, service: 'x', time: 1 }).success).toBe(false);
  });
});
