import { query } from './_generated/server';
import { requireRole } from './lib/auth';

/** Server-side teacher check; teacher functions arrive with M4. */
export const access = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    return { ok: true as const, displayName: user.displayName };
  },
});
