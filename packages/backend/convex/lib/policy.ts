import { resolvePolicy, type PolicySettings } from '@videdoo/shared';
import type { MutationCtx, QueryCtx } from '../_generated/server';

/** Policy numbers: the admin's `settings` document over the defaults in packages/shared. */
export async function getPolicy(ctx: QueryCtx | MutationCtx): Promise<PolicySettings> {
  const doc = await ctx.db
    .query('settings')
    .withIndex('by_key', (q) => q.eq('key', 'global'))
    .unique();
  return resolvePolicy(doc?.values);
}
