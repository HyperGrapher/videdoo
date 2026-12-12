import { query } from './_generated/server';
import { requireRole } from './lib/auth';

/** Proves the server-side admin check end to end. Real admin functions arrive with M4 and later. */
export const access = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'admin');
    return { ok: true as const, displayName: user.displayName };
  },
});
