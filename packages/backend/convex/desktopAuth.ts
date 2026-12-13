import { ConvexError, v } from 'convex/values';
import { DAY_MS } from '@videdoo/shared';
import type { Doc } from './_generated/dataModel';
import { mutation, type MutationCtx } from './_generated/server';
import { requireUser } from './lib/auth';
import { randomToken, safeEqual, sha256Base64Url } from './lib/crypto';

// Sign-in for the desktop app (plan/06), as an OAuth-style code exchange with PKCE:
//
//  1. The app opens the web app's /desktop/sign-in page in the system browser with a `challenge`
//     (SHA-256 of a random `verifier` that only the app knows) and a `state`.
//  2. The page, signed in with Clerk as usual, calls `start` and sends the one-time `code` back to
//     the app through the videdoo:// link.
//  3. The app calls `exchange` with the code and its verifier and gets a long-lived refresh token,
//     which it keeps in the operating system's secure storage.
//  4. The app calls `token` whenever it needs to talk to Convex. The deployment signs a short JWT
//     for the user (`ctx.auth.signJwt`), accepted through the `customJwt` provider in auth.config.ts.
//
// Signing out of a device deletes its session. A suspended account gets no new tokens.

export const DESKTOP_AUDIENCE = 'videdoo-desktop';
export const LINK_TTL_MS = 2 * 60 * 1000;
export const SESSION_TTL_MS = 30 * DAY_MS;
export const TOKEN_TTL_S = 10 * 60;
const MAX_LIVE_LINKS = 5;
const MAX_SESSIONS = 10;
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const VERIFIER = /^[A-Za-z0-9_-]{43,128}$/;

function desktopError(code: 'SESSION_ENDED' | 'INVALID_REQUEST') {
  return new ConvexError({ code });
}

/** Makes the one-time code for a signed-in person (also used by the dev tools in e2e tests). */
export async function createDesktopLink(
  ctx: MutationCtx,
  user: Doc<'users'>,
  challenge: string,
): Promise<string> {
  {
    if (!CHALLENGE.test(challenge)) throw desktopError('INVALID_REQUEST');
    const now = Date.now();
    const links = await ctx.db
      .query('desktopLinks')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();
    const live = links.filter((link) => link.expiresAt > now);
    for (const link of links) if (link.expiresAt <= now) await ctx.db.delete(link._id);
    if (live.length >= MAX_LIVE_LINKS) throw desktopError('INVALID_REQUEST');

    const code = randomToken();
    await ctx.db.insert('desktopLinks', {
      codeHash: await sha256Base64Url(code),
      challenge,
      userId: user._id,
      expiresAt: now + LINK_TTL_MS,
    });
    return code;
  }
}

/** Called by the web app after the person signed in: makes the one-time code for the app. */
export const start = mutation({
  args: { challenge: v.string() },
  handler: async (ctx, { challenge }) => {
    const user = await requireUser(ctx);
    return { code: await createDesktopLink(ctx, user, challenge) };
  },
});

/**
 * Called by the app (not signed in yet): trades the code and the verifier for a refresh token.
 * A bad code answers `null` instead of throwing, because a throw would also undo the deletion of
 * the code, and a code must not survive a wrong guess.
 */
export const exchange = mutation({
  args: { code: v.string(), verifier: v.string(), deviceName: v.string() },
  handler: async (ctx, { code, verifier, deviceName }) => {
    if (!VERIFIER.test(verifier) || code.length > 200) return null;
    const codeHash = await sha256Base64Url(code);
    const link = await ctx.db
      .query('desktopLinks')
      .withIndex('by_codeHash', (q) => q.eq('codeHash', codeHash))
      .unique();
    if (!link) return null;
    // A code works once, whatever happens next.
    await ctx.db.delete(link._id);
    const now = Date.now();
    if (link.expiresAt <= now) return null;
    if (!safeEqual(await sha256Base64Url(verifier), link.challenge)) return null;
    const user = await ctx.db.get(link.userId);
    if (!user || user.status !== 'active') return null;

    // Keep the newest sessions only, so a device that was never signed out does not pile up.
    const sessions = await ctx.db
      .query('desktopSessions')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .collect();
    const alive = sessions
      .filter((session) => session.expiresAt > now)
      .sort((a, b) => b.lastUsedAt - a.lastUsedAt);
    for (const session of sessions) {
      if (session.expiresAt <= now || alive.indexOf(session) >= MAX_SESSIONS - 1) {
        await ctx.db.delete(session._id);
      }
    }

    const refreshToken = randomToken();
    const expiresAt = now + SESSION_TTL_MS;
    await ctx.db.insert('desktopSessions', {
      userId: user._id,
      tokenHash: await sha256Base64Url(refreshToken),
      deviceName: deviceName.slice(0, 80),
      createdAt: now,
      lastUsedAt: now,
      expiresAt,
    });
    return { refreshToken, expiresAt };
  },
});

/**
 * A short-lived token for Convex, signed by this deployment. The app asks again a minute or so
 * before it runs out. A mutation, because only mutations can sign (`ctx.auth.signJwt`).
 */
export const token = mutation({
  args: { refreshToken: v.string() },
  handler: async (ctx, { refreshToken }) => {
    if (refreshToken.length > 200) throw desktopError('SESSION_ENDED');
    const tokenHash = await sha256Base64Url(refreshToken);
    const session = await ctx.db
      .query('desktopSessions')
      .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
      .unique();
    if (!session) throw desktopError('SESSION_ENDED');
    const now = Date.now();
    const user = await ctx.db.get(session.userId);
    // An ended session is not deleted here (a throw would undo it); the next sign-in clears it.
    if (session.expiresAt <= now || !user || user.status !== 'active') {
      throw desktopError('SESSION_ENDED');
    }
    // Writing on every call would make the session row a hot spot; once a minute is enough.
    if (now - session.lastUsedAt > 60_000) await ctx.db.patch(session._id, { lastUsedAt: now });
    const jwt = await ctx.auth.signJwt({
      // `sub` is the Clerk id, so every function finds the same account as for a web sign-in.
      claims: { aud: DESKTOP_AUDIENCE, sub: user.clerkId },
      expiresInSeconds: TOKEN_TTL_S,
    });
    return { token: jwt, expiresAt: now + TOKEN_TTL_S * 1000 };
  },
});

/** Signs this device out. Safe to call twice. */
export const signOut = mutation({
  args: { refreshToken: v.string() },
  handler: async (ctx, { refreshToken }) => {
    if (refreshToken.length > 200) return;
    const tokenHash = await sha256Base64Url(refreshToken);
    const session = await ctx.db
      .query('desktopSessions')
      .withIndex('by_tokenHash', (q) => q.eq('tokenHash', tokenHash))
      .unique();
    if (session) await ctx.db.delete(session._id);
  },
});
