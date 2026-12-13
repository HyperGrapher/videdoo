import { ConvexError, v } from 'convex/values';
import { DAY_MS } from '@videdoo/shared';
import { internal } from './_generated/api';
import { action, internalMutation, mutation } from './_generated/server';
import { requireUser } from './lib/auth';
import { r2Config, uploadUrl } from './lib/r2';
import { requestIceServers, type IceServer } from './turn';

/** Tech checks one person may start in 24 hours (each one makes TURN credentials and an upload URL). */
export const CHECKS_PER_DAY = 10;
/** The size of the upload speed probe: enough to measure, small enough to be quick on a slow line. */
export const PROBE_BYTES = 2_000_000;
/** TURN credentials of a tech check only need to last a few minutes. */
export const CHECK_TTL_SECONDS = 600;

/**
 * Who may run the check: an applicant (an account that is not a teacher yet and has an
 * application that is not waiting for review), at most `CHECKS_PER_DAY` times a day.
 */
export const authorize = internalMutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    if (user.roles.includes('teacher')) throw new ConvexError({ code: 'ALREADY_TEACHER' });
    const application = await ctx.db
      .query('teacherApplications')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (!application) throw new ConvexError({ code: 'NO_APPLICATION' });
    if (application.status === 'approved') throw new ConvexError({ code: 'APPLICATION_LOCKED' });
    const now = Date.now();
    const recent = await ctx.db
      .query('techChecks')
      .withIndex('by_user_at', (q) => q.eq('userId', user._id).gt('at', now - DAY_MS))
      .take(CHECKS_PER_DAY);
    if (recent.length >= CHECKS_PER_DAY) throw new ConvexError({ code: 'TOO_MANY_REQUESTS' });
    await ctx.db.insert('techChecks', { userId: user._id, at: now });
    return { userId: user._id };
  },
});

/**
 * Everything the desktop app needs to run the network part of the check: temporary ICE servers
 * (to see whether a relay candidate appears) and a signed URL for a throwaway 2 MB upload (to
 * measure the upload speed to our storage). The object is under `techcheck/` and expires with an
 * R2 lifecycle rule (docs/plan/01).
 */
export const begin = action({
  args: {},
  handler: async (
    ctx,
  ): Promise<{
    iceServers: IceServer[];
    turn: boolean;
    upload: { url: string; headers: Record<string, string>; bytes: number } | null;
  }> => {
    const { userId } = await ctx.runMutation(internal.techCheck.authorize, {});
    const { iceServers, turn } = await requestIceServers(CHECK_TTL_SECONDS);
    const config = r2Config();
    if (!config) return { iceServers, turn, upload: null };
    const key = `techcheck/${userId}/${crypto.randomUUID()}.bin`;
    const { url, headers } = await uploadUrl(config, key, 'application/octet-stream', PROBE_BYTES);
    return { iceServers, turn, upload: { url, headers, bytes: PROBE_BYTES } };
  },
});

/**
 * Keeps the verdict on the application (plan/08 `/teach/apply`: "tech check ... result saved").
 * `passedAt` is set only for a passing check; a failed one is not stored, so the wizard keeps
 * asking for a pass.
 */
export const save = mutation({
  args: {
    passed: v.boolean(),
    uploadMbps: v.number(),
    turnOk: v.boolean(),
  },
  handler: async (ctx, { passed, uploadMbps, turnOk }) => {
    const user = await requireUser(ctx);
    if (user.roles.includes('teacher')) throw new ConvexError({ code: 'ALREADY_TEACHER' });
    const application = await ctx.db
      .query('teacherApplications')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (!application) throw new ConvexError({ code: 'NO_APPLICATION' });
    if (application.status === 'approved') throw new ConvexError({ code: 'APPLICATION_LOCKED' });
    if (!passed) return { saved: false };
    if (!Number.isFinite(uploadMbps) || uploadMbps < 0) {
      throw new ConvexError({ code: 'INVALID_RESULT' });
    }
    await ctx.db.patch(application._id, {
      techCheck: {
        passedAt: Date.now(),
        // One decimal is plenty, and a modified client cannot store a huge number.
        uploadMbps: Math.min(10_000, Math.round(uploadMbps * 10) / 10),
        turnOk,
      },
      updatedAt: Date.now(),
    });
    return { saved: true };
  },
});
