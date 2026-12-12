/// <reference types="vite/client" />
import { convexTest } from 'convex-test';
import { describe, expect, it } from 'vitest';
import { healthPingSchema } from '@videdoo/shared';
import { api } from './_generated/api';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

describe('health.ping', () => {
  it('returns an ok result that matches the shared schema', async () => {
    const t = convexTest(schema, modules);
    const result = await t.query(api.health.ping, {});
    expect(healthPingSchema.parse(result).ok).toBe(true);
  });
});
