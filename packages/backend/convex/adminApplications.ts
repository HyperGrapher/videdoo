import { ConvexError, v } from 'convex/values';
import { MAX_REJECTION_REASON, rejectionSchema } from '@videdoo/shared';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type MutationCtx } from './_generated/server';
import { requireRole } from './lib/auth';
import { privateReadUrl, publicReadUrl, r2Config } from './lib/r2';
import { fileLabel } from './lib/teachers';
import { applicationStatusValidator } from './lib/validators';

async function audit(
  ctx: MutationCtx,
  actorId: Id<'users'>,
  action: string,
  applicationId: Id<'teacherApplications'>,
  data?: Record<string, unknown>,
) {
  await ctx.db.insert('auditLog', {
    actorId,
    action,
    target: `teacherApplications:${applicationId}`,
    data,
    createdAt: Date.now(),
  });
}

/** The queue: oldest submission first, so nobody waits behind newer ones. */
export const list = query({
  args: { status: applicationStatusValidator },
  handler: async (ctx, { status }) => {
    await requireRole(ctx, 'admin');
    const rows = await ctx.db
      .query('teacherApplications')
      .withIndex('by_status', (q) => q.eq('status', status))
      .order(status === 'submitted' ? 'asc' : 'desc')
      .take(100);
    return await Promise.all(
      rows.map(async (row) => {
        const user = await ctx.db.get(row.userId);
        return {
          _id: row._id,
          displayName: user?.displayName ?? '',
          email: user?.email ?? '',
          type: row.type,
          teachingLanguages: row.teachingLanguages ?? [],
          headline: row.headline ?? '',
          submittedAt: row.submittedAt,
          reviewedAt: row.reviewedAt,
        };
      }),
    );
  },
});

/** Everything the reviewer needs, with short-lived links to the private files. */
export const get = query({
  args: { applicationId: v.string() },
  handler: async (ctx, { applicationId }) => {
    await requireRole(ctx, 'admin');
    const id = ctx.db.normalizeId('teacherApplications', applicationId);
    const application = id ? await ctx.db.get(id) : null;
    if (!application) return null;
    const user = await ctx.db.get(application.userId);
    const reviewer = application.reviewedBy ? await ctx.db.get(application.reviewedBy) : null;
    const config = r2Config();
    return {
      _id: application._id,
      status: application.status,
      displayName: user?.displayName ?? '',
      email: user?.email ?? '',
      type: application.type,
      teachingLanguages: application.teachingLanguages ?? [],
      spokenLanguages: application.spokenLanguages ?? [],
      headline: application.headline ?? '',
      about: application.about ?? '',
      specialties: application.specialties ?? [],
      photoUrl: application.photoKey ? await publicReadUrl(config, application.photoKey) : null,
      introVideoUrl: application.introVideoKey
        ? await publicReadUrl(config, application.introVideoKey)
        : null,
      credentials: await Promise.all(
        (application.credentialKeys ?? []).map(async (key) => ({
          name: fileLabel(key),
          url: await privateReadUrl(config, key),
        })),
      ),
      submittedAt: application.submittedAt,
      reviewedAt: application.reviewedAt,
      reviewNote: application.reviewNote,
      reviewedByName: reviewer?.displayName,
    };
  },
});

function assertSubmitted(
  application: Doc<'teacherApplications'> | null,
): Doc<'teacherApplications'> {
  if (!application) throw new ConvexError({ code: 'NOT_FOUND' });
  if (application.status !== 'submitted') throw new ConvexError({ code: 'NOT_SUBMITTED' });
  return application;
}

/** Approves a submitted application: creates the teacher profile and gives the account the teacher role. */
export const approve = mutation({
  args: { applicationId: v.id('teacherApplications') },
  handler: async (ctx, { applicationId }) => {
    const admin = await requireRole(ctx, 'admin');
    const application = assertSubmitted(await ctx.db.get(applicationId));
    const user = await ctx.db.get(application.userId);
    if (!user) throw new ConvexError({ code: 'NOT_FOUND' });
    if (user.status !== 'active') throw new ConvexError({ code: 'APPLICANT_INACTIVE' });

    const { type, teachingLanguages, headline, about, specialties, photoKey, introVideoKey } =
      application;
    if (
      !type ||
      !teachingLanguages ||
      !headline ||
      !about ||
      !specialties ||
      !photoKey ||
      !introVideoKey
    ) {
      // submit() checks all of this; a row that got here without it was changed by hand.
      throw new ConvexError({ code: 'INCOMPLETE' });
    }

    const now = Date.now();
    const content = {
      type,
      teachingLanguages,
      spokenLanguages: application.spokenLanguages ?? [],
      headline,
      about,
      searchText: `${headline}\n${about}`,
      introVideoKey,
      photoKey,
      specialties,
    };
    const existing = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, content);
    } else {
      await ctx.db.insert('teacherProfiles', {
        userId: user._id,
        ...content,
        timeZone: user.timeZone,
        minNoticeMinutes: 120,
        bufferMinutes: 10,
        instantBooking: false,
        prices: {},
        packageDiscounts: {},
        offersTrial: false,
        visible: true,
        // Listed once the teacher has set a lesson price (/teach/pricing).
        listed: false,
        stats: {
          lessonsTaught: 0,
          students: 0,
          ratingAvg: 0,
          ratingCount: 0,
          attendanceRate: 0,
          cancellationRate: 0,
          onTimeUploadRate: 0,
          responseMinutesMedian: 0,
        },
        registeredAt: now,
      });
    }
    if (!user.roles.includes('teacher')) {
      await ctx.db.patch(user._id, { roles: [...user.roles, 'teacher'] });
    }
    await ctx.db.patch(application._id, {
      status: 'approved',
      reviewedBy: admin._id,
      reviewedAt: now,
      reviewNote: undefined,
      updatedAt: now,
    });
    await audit(ctx, admin._id, 'teacherApplication.approve', application._id, {
      userId: user._id,
      type,
    });
  },
});

/** Rejects with a reason the applicant sees; they can edit and submit again. */
export const reject = mutation({
  args: { applicationId: v.id('teacherApplications'), reason: v.string() },
  handler: async (ctx, { applicationId, reason }) => {
    const admin = await requireRole(ctx, 'admin');
    const application = assertSubmitted(await ctx.db.get(applicationId));
    const parsed = rejectionSchema.safeParse({ reason });
    if (!parsed.success) {
      throw new ConvexError({ code: 'INVALID_REASON', max: MAX_REJECTION_REASON });
    }
    const now = Date.now();
    await ctx.db.patch(application._id, {
      status: 'rejected',
      reviewNote: parsed.data.reason,
      reviewedBy: admin._id,
      reviewedAt: now,
      updatedAt: now,
    });
    await audit(ctx, admin._id, 'teacherApplication.reject', application._id, {
      userId: application.userId,
      reason: parsed.data.reason,
    });
  },
});
