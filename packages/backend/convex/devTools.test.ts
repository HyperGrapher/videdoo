import { convexTest } from 'convex-test';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { internal } from './_generated/api';
import { assertDevTools } from './devTools';
import schema from './schema';

const modules = import.meta.glob(['./**/*.*s', '!./**/*.test.ts']);

afterEach(() => vi.unstubAllEnvs());

describe('dev tools guard', () => {
  it('only passes where DEV_TOOLS is "on"', () => {
    expect(() => assertDevTools({ DEV_TOOLS: 'on' })).not.toThrow();
    for (const value of [undefined, '', 'off', 'true', '1', 'ON']) {
      expect(() => assertDevTools({ DEV_TOOLS: value })).toThrow();
    }
  });

  it('every dev function refuses to run when the flag is not set', async () => {
    vi.stubEnv('DEV_TOOLS', '');
    const t = convexTest(schema, modules);
    const calls = [
      t.mutation(internal.devTools.setRoles, { clerkId: 'x', roles: ['admin'] }),
      t.mutation(internal.devTools.deleteUser, { clerkId: 'x' }),
      t.mutation(internal.devTools.deleteCampaignsNamed, { name: 'x' }),
      t.mutation(internal.devTools.r2Probe, { name: 'x', size: 1 }),
      t.mutation(internal.devTools.makeTeacher, {
        clerkId: 'x',
        headline: 'x',
        lesson25Cents: 1,
        lesson50Cents: 1,
      }),
    ];
    for (const call of calls) {
      await expect(call).rejects.toThrow(/DISABLED/);
    }
  });
});
