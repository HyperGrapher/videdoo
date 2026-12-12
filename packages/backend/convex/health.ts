import { query } from './_generated/server';

/** Smoke-test query that the web hello page calls. Public and read-only; returns no user data. */
export const ping = query({
  args: {},
  handler: async () => {
    return { ok: true as const, service: 'videdoo' as const, time: Date.now() };
  },
});
