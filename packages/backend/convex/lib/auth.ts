import { ConvexError } from 'convex/values';
import type { Role } from '@videdoo/shared';
import type { Doc } from '../_generated/dataModel';
import type { MutationCtx, QueryCtx } from '../_generated/server';

type Ctx = QueryCtx | MutationCtx;

/** Error codes the web app can match on (ConvexError data.code). */
export type AuthErrorCode = 'UNAUTHENTICATED' | 'NO_ACCOUNT' | 'SUSPENDED' | 'FORBIDDEN';

export function authError(code: AuthErrorCode): ConvexError<{ code: AuthErrorCode }> {
  return new ConvexError({ code });
}

/** The signed-in user's row, or null when signed out or not yet synced. */
export async function getCurrentUser(ctx: Ctx): Promise<Doc<'users'> | null> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) return null;
  return await ctx.db
    .query('users')
    .withIndex('by_clerkId', (q) => q.eq('clerkId', identity.subject))
    .unique();
}

/** Signed in, synced and not suspended. Every function that touches user data starts with this. */
export async function requireUser(ctx: Ctx): Promise<Doc<'users'>> {
  const identity = await ctx.auth.getUserIdentity();
  if (!identity) throw authError('UNAUTHENTICATED');
  const user = await getCurrentUser(ctx);
  if (!user) throw authError('NO_ACCOUNT');
  if (user.status === 'suspended') throw authError('SUSPENDED');
  return user;
}

/** Like requireUser, and the account must hold the role. Roles are always checked on the server. */
export async function requireRole(ctx: Ctx, role: Role): Promise<Doc<'users'>> {
  const user = await requireUser(ctx);
  if (!user.roles.includes(role)) throw authError('FORBIDDEN');
  return user;
}
