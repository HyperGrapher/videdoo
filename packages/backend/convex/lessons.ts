import { v } from 'convex/values';
import {
  HOUR_MS,
  MINUTE_MS,
  OCCUPYING_STATUSES,
  TRIAL_COUNTING_STATUSES,
  accountKeys,
  canProposeTime,
  canStudentCancel,
  canTeacherCancel,
  commissionKeyFor,
  effectiveExpiry,
  endNeedsConfirm,
  isVerified,
  lessonPriceFor,
  packageLessonCents,
  pickCommissionRate,
  proposalExpiresAt,
  requestExpiresAt,
  reminderSlotMinutes,
  stripContactDetails,
  trialEligibility,
  type CampaignRates,
  absenceReportableFrom,
  autoConfirmAtFor,
} from '@videdoo/shared';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import {
  internalMutation,
  mutation,
  query,
  type MutationCtx,
  type QueryCtx,
} from './_generated/server';
import { requireRole, requireUser } from './lib/auth';
import { attendanceOf, loadParticipant, recordPing, saveAttendance, windowOf } from './lib/callOps';
import { postTransaction } from './lib/ledger';
import { completeLesson, refundTeacherAbsence } from './lib/completion';
import { saveRating } from './lib/ratings';
import { ensureRecording } from './lib/recordingOps';
import { publicReadUrl, r2Config } from './lib/r2';
import {
  assertPackageCovers,
  endLessonWithRefund,
  lessonError,
  notify,
  scheduleReminders,
} from './lib/lessonOps';
import { getPolicy } from './lib/policy';
import { studentIsFree, teacherCanTake } from './lib/schedule';
import { bookingKindValidator, learnableLanguageValidator } from './lib/validators';

const MAX_LISTED = 100;
const MAX_CANCEL_REASON = 300;

// --- Reading helpers ---

async function activeCampaigns(ctx: QueryCtx, now: number): Promise<CampaignRates[]> {
  const rows = await ctx.db
    .query('commissionCampaigns')
    .withIndex('by_active_startsAt', (q) => q.eq('active', true).lte('startsAt', now))
    .collect();
  return rows
    .filter((row) => row.endsAt > now)
    .map((row) => ({
      _id: row._id,
      startsAt: row.startsAt,
      endsAt: row.endsAt,
      active: row.active,
      eligibility: row.eligibility,
      rates: row.rates,
    }));
}

async function loadLesson(ctx: QueryCtx, lessonId: Id<'lessons'>) {
  const lesson = await ctx.db.get(lessonId);
  if (!lesson) throw lessonError('NOT_FOUND');
  return lesson;
}

function sideOf(lesson: Doc<'lessons'>, user: Doc<'users'>): 'student' | 'teacher' {
  if (lesson.studentId === user._id) return 'student';
  if (lesson.teacherId === user._id) return 'teacher';
  throw lessonError('FORBIDDEN');
}

async function teacherProfileOf(ctx: QueryCtx, lesson: Doc<'lessons'>) {
  const profile = await ctx.db.get(lesson.teacherProfileId);
  if (!profile) throw lessonError('NOT_FOUND');
  return profile;
}

// --- Booking ---

/**
 * Books a lesson (plan/03 "Booking"). Inside one mutation it checks the slot is still free for both
 * people, the trial rules and the balance, creates the lesson and holds the price in escrow, so two
 * students cannot take the same slot. Instant-booking teachers confirm at once; otherwise the
 * request waits for the teacher for up to 48 h.
 */
export const book = mutation({
  args: {
    teacherId: v.id('users'),
    language: learnableLanguageValidator,
    kind: bookingKindValidator,
    durationMin: v.number(),
    startsAt: v.number(),
    packageId: v.optional(v.id('packages')),
    note: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const student = await requireRole(ctx, 'student');
    const now = Date.now();
    const policy = await getPolicy(ctx);
    const booking = policy.booking;

    if (args.teacherId === student._id) throw lessonError('OWN_LESSON');
    if (args.durationMin !== 25 && args.durationMin !== 50) throw lessonError('INVALID_DURATION');
    if (!Number.isFinite(args.startsAt) || args.startsAt <= now) throw lessonError('SLOT_TAKEN');
    if (args.startsAt > now + booking.bookingHorizonDays * 24 * HOUR_MS) {
      throw lessonError('TOO_FAR_AHEAD');
    }

    const teacher = await ctx.db.get(args.teacherId);
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', args.teacherId))
      .unique();
    if (!teacher || teacher.status !== 'active' || !profile || !profile.visible) {
      throw lessonError('TEACHER_UNAVAILABLE');
    }
    if (!profile.teachingLanguages.some((l) => l.code === args.language)) {
      throw lessonError('LANGUAGE_NOT_TAUGHT');
    }

    const slot = { startsAt: args.startsAt, endsAt: args.startsAt + args.durationMin * MINUTE_MS };

    // What it costs and where the money comes from.
    let priceCents: number;
    let rate: { rateBp: number; campaignId?: string };
    let pkg: Doc<'packages'> | null = null;
    if (args.kind === 'package') {
      if (!args.packageId) throw lessonError('PACKAGE_REQUIRED');
      pkg = await ctx.db.get(args.packageId);
      if (!pkg || pkg.studentId !== student._id || pkg.teacherId !== args.teacherId) {
        throw lessonError('PACKAGE_NOT_FOUND');
      }
      if (pkg.status !== 'active' || pkg.lessonsUsed >= pkg.size)
        throw lessonError('PACKAGE_USED_UP');
      if (pkg.durationMin !== args.durationMin) throw lessonError('PACKAGE_DURATION');
      if (slot.startsAt > effectiveExpiry(pkg)) throw lessonError('PACKAGE_EXPIRED');
      priceCents = packageLessonCents(pkg.remainingCents, pkg.size - pkg.lessonsUsed);
      rate = {
        rateBp: pkg.commissionRateBp,
        ...(pkg.campaignId ? { campaignId: pkg.campaignId } : {}),
      };
    } else {
      const price = lessonPriceFor(profile.prices, args.kind, args.durationMin);
      if (price === undefined) throw lessonError('NOT_OFFERED');
      priceCents = price;
      if (args.kind === 'trial') {
        if (!profile.offersTrial) throw lessonError('NOT_OFFERED');
        const mine = await ctx.db
          .query('lessons')
          .withIndex('by_student_startsAt', (q) => q.eq('studentId', student._id))
          .collect();
        const trialTeachers = mine
          .filter(
            (lesson) => lesson.kind === 'trial' && TRIAL_COUNTING_STATUSES.includes(lesson.status),
          )
          .map((lesson) => lesson.teacherId as string);
        const eligibility = trialEligibility(trialTeachers, args.teacherId, booking);
        if (eligibility !== 'ok') throw lessonError(eligibility.toUpperCase());
      }
      rate = pickCommissionRate({
        teacherRegisteredAt: profile.registeredAt,
        studentRegisteredAt: student.createdAt,
        key: commissionKeyFor(args.kind),
        now,
        campaigns: await activeCampaigns(ctx, now),
        defaults: policy.commissionBp,
      });
    }

    // The slot must still be free for the teacher and for the student.
    if (!(await teacherCanTake(ctx, profile, now, slot))) throw lessonError('SLOT_TAKEN');
    if (!(await studentIsFree(ctx, student._id, slot))) throw lessonError('STUDENT_BUSY');

    const filtered = args.note
      ? stripContactDetails(args.note.slice(0, booking.maxNoteChars))
      : null;
    const entry = student.learning.find((l) => l.language === args.language);
    const instant = profile.instantBooking;

    const lessonId = await ctx.db.insert('lessons', {
      teacherId: args.teacherId,
      studentId: student._id,
      teacherProfileId: profile._id,
      language: args.language,
      kind: args.kind,
      ...(pkg ? { packageId: pkg._id } : {}),
      durationMin: args.durationMin,
      startsAt: slot.startsAt,
      endsAt: slot.endsAt,
      priceCents,
      commissionRateBp: rate.rateBp,
      ...(rate.campaignId ? { campaignId: rate.campaignId as Id<'commissionCampaigns'> } : {}),
      status: instant ? 'confirmed' : 'requested',
      ...(filtered && filtered.text ? { requestNote: filtered.text } : {}),
      ...(entry ? { learningSnapshot: entry } : {}),
      ...(instant
        ? { acceptedAt: now }
        : { requestExpiresAt: requestExpiresAt(now, slot.startsAt, booking) }),
      createdAt: now,
    });

    // Escrow hold, in the same mutation.
    if (pkg) {
      await postTransaction(ctx, {
        type: 'package_book',
        idempotencyKey: `package_book:${lessonId}`,
        lessonId,
        packageId: pkg._id,
        actorId: student._id,
        entries: [
          { accountKey: accountKeys.package(pkg._id), amountCents: -priceCents },
          { accountKey: accountKeys.escrow(lessonId), amountCents: priceCents },
        ],
      });
      const lessonsUsed = pkg.lessonsUsed + 1;
      await ctx.db.patch(pkg._id, {
        remainingCents: pkg.remainingCents - priceCents,
        lessonsUsed,
        status: lessonsUsed >= pkg.size ? 'used' : 'active',
      });
    } else {
      await postTransaction(ctx, {
        type: 'escrow_hold',
        idempotencyKey: `escrow_hold:${lessonId}`,
        lessonId,
        actorId: student._id,
        entries: [
          { accountKey: accountKeys.studentWallet(student._id), amountCents: -priceCents },
          { accountKey: accountKeys.escrow(lessonId), amountCents: priceCents },
        ],
      });
    }

    const lesson = (await ctx.db.get(lessonId))!;
    const data = { name: student.displayName, startsAt: slot.startsAt };
    if (instant) {
      await notify(ctx, args.teacherId, 'lesson_booked', { lessonId }, data);
      await scheduleReminders(ctx, lesson, booking);
    } else {
      await notify(ctx, args.teacherId, 'lesson_requested', { lessonId }, data);
      await ctx.scheduler.runAt(lesson.requestExpiresAt!, internal.lessons.expireRequest, {
        lessonId,
      });
    }
    return {
      lessonId,
      status: lesson.status,
      noteFiltered: filtered?.blocked ?? false,
    };
  },
});

// --- Teacher answers a request ---

export const accept = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireRole(ctx, 'teacher');
    const lesson = await loadLesson(ctx, lessonId);
    if (lesson.teacherId !== user._id) throw lessonError('FORBIDDEN');
    if (lesson.status !== 'requested') throw lessonError('WRONG_STATUS');
    const now = Date.now();
    if (lesson.startsAt <= now || (lesson.requestExpiresAt ?? 0) <= now) {
      throw lessonError('REQUEST_EXPIRED');
    }
    // The request holds the time, so the slot is checked without this lesson.
    const profile = await teacherProfileOf(ctx, lesson);
    const slot = { startsAt: lesson.startsAt, endsAt: lesson.endsAt };
    if (!(await teacherCanTake(ctx, profile, now, slot, lesson._id, true))) {
      throw lessonError('SLOT_TAKEN');
    }
    await ctx.db.patch(lessonId, {
      revision: (lesson.revision ?? 0) + 1,
      status: 'confirmed',
      acceptedAt: now,
      requestExpiresAt: undefined,
      proposal: undefined,
    });
    const policy = await getPolicy(ctx);
    await scheduleReminders(ctx, { ...lesson, status: 'confirmed' }, policy.booking);
    await notify(
      ctx,
      lesson.studentId,
      'lesson_accepted',
      { lessonId },
      {
        name: user.displayName,
        startsAt: lesson.startsAt,
      },
    );
  },
});

/** The testing shortcut starts the lesson this long after the click (the room opens earlier). */
const TEST_START_DELAY_MS = MINUTE_MS;

/** True where the test UI is switched on (the TEST_UI flag, or the dev tools on local backends). */
function testUiOn(): boolean {
  return process.env.TEST_UI === 'true' || process.env.DEV_TOOLS === 'on';
}

/**
 * For testing only: either person starts the lesson in a minute, without the teacher's answer or
 * the booked time. A request is confirmed first (the credits are already held), then the lesson
 * is moved to start in a minute (the room is already open). Refused wherever TEST_UI is not on.
 */
export const startNowForTesting = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    if (!testUiOn()) throw lessonError('FORBIDDEN');
    const user = await requireUser(ctx);
    const lesson = await loadLesson(ctx, lessonId);
    if (lesson.studentId !== user._id && lesson.teacherId !== user._id) {
      throw lessonError('FORBIDDEN');
    }
    if (lesson.status !== 'requested' && lesson.status !== 'confirmed') {
      throw lessonError('WRONG_STATUS');
    }
    const now = Date.now();
    await ctx.db.patch(lessonId, {
      revision: (lesson.revision ?? 0) + 1,
      status: 'confirmed',
      acceptedAt: lesson.acceptedAt ?? now,
      startsAt: now + TEST_START_DELAY_MS,
      endsAt: now + TEST_START_DELAY_MS + lesson.durationMin * MINUTE_MS,
      requestExpiresAt: undefined,
      proposal: undefined,
    });
    // Old reminder and expiry jobs check the start time and status, so they skip this lesson.
  },
});

/** Declines a request; the optional reason is shown to the student like a cancel reason. */
export const decline = mutation({
  args: { lessonId: v.id('lessons'), reason: v.optional(v.string()) },
  handler: async (ctx, { lessonId, reason }) => {
    const user = await requireRole(ctx, 'teacher');
    const lesson = await loadLesson(ctx, lessonId);
    if (lesson.teacherId !== user._id) throw lessonError('FORBIDDEN');
    if (lesson.status !== 'requested') throw lessonError('WRONG_STATUS');
    await endLessonWithRefund(ctx, lesson, 'declined', {
      cancelledBy: 'teacher',
      reason: reason?.trim().slice(0, MAX_CANCEL_REASON) || undefined,
      actorId: user._id,
    });
    await notify(
      ctx,
      lesson.studentId,
      'lesson_declined',
      { lessonId },
      {
        name: user.displayName,
        startsAt: lesson.startsAt,
      },
    );
  },
});

// --- Cancel ---

export const cancel = mutation({
  args: { lessonId: v.id('lessons'), reason: v.optional(v.string()) },
  handler: async (ctx, { lessonId, reason }) => {
    const user = await requireUser(ctx);
    const lesson = await loadLesson(ctx, lessonId);
    const side = sideOf(lesson, user);
    const now = Date.now();
    const policy = await getPolicy(ctx);
    const text = reason?.trim().slice(0, MAX_CANCEL_REASON) || undefined;
    const otherId = side === 'student' ? lesson.teacherId : lesson.studentId;

    if (side === 'student') {
      if (!canStudentCancel(lesson, now, policy.booking)) {
        throw lessonError(lesson.status === 'confirmed' ? 'TOO_LATE_TO_CANCEL' : 'WRONG_STATUS');
      }
      await endLessonWithRefund(ctx, lesson, 'cancelled_by_student', {
        cancelledBy: 'student',
        reason: text,
        actorId: user._id,
      });
    } else {
      if (!canTeacherCancel(lesson, now)) throw lessonError('WRONG_STATUS');
      await endLessonWithRefund(ctx, lesson, 'cancelled_by_teacher', {
        cancelledBy: 'teacher',
        reason: text,
        actorId: user._id,
      });
    }
    await notify(
      ctx,
      otherId,
      'lesson_cancelled',
      { lessonId },
      {
        name: user.displayName,
        startsAt: lesson.startsAt,
      },
    );
  },
});

// --- Propose another time ---

/**
 * Either side can propose a new time; the other side has to accept, otherwise the original booking
 * stands (plan/03). For a request, only the teacher can propose, and the student then has until the
 * earlier of 48 h or the proposed start to answer. Not possible within 24 h of a confirmed start.
 */
export const proposeTime = mutation({
  args: { lessonId: v.id('lessons'), startsAt: v.number() },
  handler: async (ctx, { lessonId, startsAt }) => {
    const user = await requireUser(ctx);
    const lesson = await loadLesson(ctx, lessonId);
    const side = sideOf(lesson, user);
    const now = Date.now();
    const policy = await getPolicy(ctx);
    if (!canProposeTime(lesson, now, policy.booking)) throw lessonError('TOO_LATE_TO_RESCHEDULE');
    if (lesson.status === 'requested' && side !== 'teacher') throw lessonError('FORBIDDEN');
    if (lesson.proposal && lesson.proposal.by !== side && lesson.proposal.expiresAt > now) {
      throw lessonError('PROPOSAL_PENDING');
    }
    if (startsAt <= now || startsAt === lesson.startsAt) throw lessonError('SLOT_TAKEN');
    if (startsAt > now + policy.booking.bookingHorizonDays * 24 * HOUR_MS) {
      throw lessonError('TOO_FAR_AHEAD');
    }

    const slot = { startsAt, endsAt: startsAt + lesson.durationMin * MINUTE_MS };
    await assertPackageCovers(ctx, lesson, slot.startsAt);
    const profile = await teacherProfileOf(ctx, lesson);
    if (!(await teacherCanTake(ctx, profile, now, slot, lesson._id)))
      throw lessonError('SLOT_TAKEN');
    if (!(await studentIsFree(ctx, lesson.studentId, slot, lesson._id)))
      throw lessonError('STUDENT_BUSY');

    const expiresAt = proposalExpiresAt(now, slot.startsAt, policy.booking);
    await ctx.db.patch(lessonId, {
      proposal: {
        by: side,
        startsAt: slot.startsAt,
        endsAt: slot.endsAt,
        createdAt: now,
        expiresAt,
      },
      // A request waits for the answer to the new time, not for the original deadline.
      ...(lesson.status === 'requested' ? { requestExpiresAt: expiresAt } : {}),
    });
    if (lesson.status === 'requested') {
      await ctx.scheduler.runAt(expiresAt, internal.lessons.expireRequest, { lessonId });
    } else {
      await ctx.scheduler.runAt(expiresAt, internal.lessons.expireProposal, { lessonId });
    }
    await notify(
      ctx,
      side === 'student' ? lesson.teacherId : lesson.studentId,
      'lesson_time_proposed',
      { lessonId },
      { name: user.displayName, startsAt: slot.startsAt },
    );
  },
});

export const respondToProposal = mutation({
  args: { lessonId: v.id('lessons'), accept: v.boolean() },
  handler: async (ctx, { lessonId, accept: accepted }) => {
    const user = await requireUser(ctx);
    const lesson = await loadLesson(ctx, lessonId);
    const side = sideOf(lesson, user);
    const now = Date.now();
    const proposal = lesson.proposal;
    if (!proposal || proposal.expiresAt <= now) throw lessonError('NO_PROPOSAL');
    if (proposal.by === side) throw lessonError('FORBIDDEN');
    const proposerId = proposal.by === 'student' ? lesson.studentId : lesson.teacherId;

    if (!accepted) {
      if (lesson.status === 'requested') {
        // The student turned down the teacher's other time: the request ends and the money returns.
        await endLessonWithRefund(ctx, lesson, 'declined', {
          cancelledBy: side,
          actorId: user._id,
        });
        await notify(
          ctx,
          proposerId,
          'lesson_declined',
          { lessonId },
          { name: user.displayName, startsAt: lesson.startsAt },
        );
      } else {
        await ctx.db.patch(lessonId, { proposal: undefined });
        await notify(
          ctx,
          proposerId,
          'lesson_proposal_declined',
          { lessonId },
          {
            name: user.displayName,
            startsAt: proposal.startsAt,
          },
        );
      }
      return;
    }

    const profile = await teacherProfileOf(ctx, lesson);
    const slot = { startsAt: proposal.startsAt, endsAt: proposal.endsAt };
    if (slot.startsAt <= now) throw lessonError('REQUEST_EXPIRED');
    await assertPackageCovers(ctx, lesson, slot.startsAt);
    if (!(await teacherCanTake(ctx, profile, now, slot, lesson._id, true)))
      throw lessonError('SLOT_TAKEN');
    if (!(await studentIsFree(ctx, lesson.studentId, slot, lesson._id)))
      throw lessonError('STUDENT_BUSY');

    const moved = { ...lesson, ...slot, status: 'confirmed' as const };
    const reliability = (await getPolicy(ctx)).reliability;
    const shortNotice =
      proposal.by === 'teacher' &&
      lesson.status === 'confirmed' &&
      lesson.startsAt - now < reliability.shortNoticeDays * 24 * HOUR_MS;
    await ctx.db.patch(lessonId, {
      ...slot,
      ...(shortNotice
        ? { teacherShortReschedules: (lesson.teacherShortReschedules ?? 0) + 1 }
        : {}),
      revision: (lesson.revision ?? 0) + 1,
      status: 'confirmed',
      acceptedAt: lesson.acceptedAt ?? now,
      requestExpiresAt: undefined,
      proposal: undefined,
    });
    const policy = await getPolicy(ctx);
    await scheduleReminders(ctx, moved, policy.booking);
    await notify(
      ctx,
      proposerId,
      'lesson_rescheduled',
      { lessonId },
      {
        name: user.displayName,
        startsAt: slot.startsAt,
      },
    );
  },
});

// --- Jobs ---

/** Gives back the money of a request nobody answered in time. */
export const expireRequest = internalMutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    await expireOne(ctx, lessonId);
  },
});

async function expireOne(ctx: MutationCtx, lessonId: Id<'lessons'>) {
  const lesson = await ctx.db.get(lessonId);
  if (!lesson || lesson.status !== 'requested') return false;
  if ((lesson.requestExpiresAt ?? 0) > Date.now()) return false; // answered or extended since
  await endLessonWithRefund(ctx, lesson, 'expired', { reason: 'no_answer' });
  const data = { startsAt: lesson.startsAt };
  await notify(ctx, lesson.studentId, 'lesson_expired', { lessonId }, data);
  await notify(ctx, lesson.teacherId, 'lesson_expired', { lessonId }, data);
  return true;
}

/** Safety net for `expireRequest`: sweeps requests whose scheduled job did not run. */
export const expireDueRequests = internalMutation({
  args: {},
  handler: async (ctx) => {
    const due = await ctx.db
      .query('lessons')
      .withIndex('by_status_requestExpiresAt', (q) =>
        q.eq('status', 'requested').lte('requestExpiresAt', Date.now()),
      )
      .take(100);
    let expired = 0;
    for (const lesson of due) if (await expireOne(ctx, lesson._id)) expired++;
    return expired;
  },
});

export const expireProposal = internalMutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const lesson = await ctx.db.get(lessonId);
    if (
      lesson?.status === 'confirmed' &&
      lesson.proposal &&
      lesson.proposal.expiresAt <= Date.now()
    ) {
      await ctx.db.patch(lessonId, { proposal: undefined });
    }
  },
});

export const sendReminder = internalMutation({
  args: { lessonId: v.id('lessons'), forStartsAt: v.number() },
  handler: async (ctx, { lessonId, forStartsAt }) => {
    const lesson = await ctx.db.get(lessonId);
    // The lesson was cancelled or moved since this reminder was scheduled.
    if (!lesson || lesson.status !== 'confirmed' || lesson.startsAt !== forStartsAt) return;
    const [student, teacher] = await Promise.all([
      ctx.db.get(lesson.studentId),
      ctx.db.get(lesson.teacherId),
    ]);
    const minutesBefore = reminderSlotMinutes(lesson.startsAt - Date.now());
    await notify(
      ctx,
      lesson.studentId,
      'lesson_reminder',
      { lessonId },
      { name: teacher?.displayName, startsAt: lesson.startsAt, minutesBefore },
    );
    await notify(
      ctx,
      lesson.teacherId,
      'lesson_reminder',
      { lessonId },
      { name: student?.displayName, startsAt: lesson.startsAt, minutesBefore },
    );
  },
});

// --- Reading ---

async function withNames(ctx: QueryCtx, lessons: Doc<'lessons'>[]) {
  const names = new Map<Id<'users'>, string>();
  const nameOf = async (id: Id<'users'>) => {
    if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.displayName ?? '');
    return names.get(id)!;
  };
  // The teacher's profile photo for the lesson rows (design spec §8.1, §8.5); one link per teacher.
  const config = r2Config();
  const photos = new Map<Id<'teacherProfiles'>, Promise<string | null>>();
  const photoOf = (id: Id<'teacherProfiles'>) => {
    if (!photos.has(id)) {
      photos.set(
        id,
        ctx.db
          .get(id)
          .then((profile) => (profile ? publicReadUrl(config, profile.photoKey) : null)),
      );
    }
    return photos.get(id)!;
  };
  return await Promise.all(
    lessons.map(async (lesson) => ({
      // Only what the pages show: not the platform's cut (commissionRateBp, campaignId).
      _id: lesson._id,
      _creationTime: lesson._creationTime,
      teacherId: lesson.teacherId,
      teacherProfileId: lesson.teacherProfileId,
      studentId: lesson.studentId,
      language: lesson.language,
      kind: lesson.kind,
      packageId: lesson.packageId,
      durationMin: lesson.durationMin,
      startsAt: lesson.startsAt,
      endsAt: lesson.endsAt,
      priceCents: lesson.priceCents,
      status: lesson.status,
      requestNote: lesson.requestNote,
      learningSnapshot: lesson.learningSnapshot,
      requestExpiresAt: lesson.requestExpiresAt,
      acceptedAt: lesson.acceptedAt,
      cancelledAt: lesson.cancelledAt,
      cancelledBy: lesson.cancelledBy,
      cancelReason: lesson.cancelReason,
      proposal: lesson.proposal,
      autoConfirmAt: lesson.autoConfirmAt,
      completedBy: lesson.completedBy,
      createdAt: lesson.createdAt,
      teacherName: await nameOf(lesson.teacherId),
      studentName: await nameOf(lesson.studentId),
      teacherPhotoUrl: await photoOf(lesson.teacherProfileId),
    })),
  );
}

/** The student's lessons, newest start first. */
export const listMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', user._id))
      .order('desc')
      .take(MAX_LISTED);
    return await withNames(ctx, rows);
  },
});

/**
 * The teachers this student has a trial lesson with that still counts (not cancelled or declined):
 * the input of `trialEligibility`, so the pages can stop offering a trial that `book` would refuse.
 * Empty for someone who has booked none.
 */
export const myTrialTeachers = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const rows = await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', user._id))
      .order('desc')
      .take(500);
    return [
      ...new Set(
        rows
          .filter(
            (lesson) => lesson.kind === 'trial' && TRIAL_COUNTING_STATUSES.includes(lesson.status),
          )
          .map((lesson) => lesson.teacherId as string),
      ),
    ];
  },
});

/** The teacher's lessons and requests, newest start first. */
export const listTeaching = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const rows = await ctx.db
      .query('lessons')
      .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', user._id))
      .order('desc')
      .take(MAX_LISTED);
    return await withNames(ctx, rows);
  },
});

/**
 * The student's teachers (plan/08 "My teachers"): everyone they have a lesson with that was not
 * declined or cancelled, with the next lesson and the package left.
 */
export const myTeachers = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const now = Date.now();
    const lessons = await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', user._id))
      .collect();
    const kept = lessons.filter((lesson) =>
      (OCCUPYING_STATUSES as readonly string[])
        .concat(['completed', 'no_show_student', 'resolved'])
        .includes(lesson.status),
    );
    const byTeacher = new Map<Id<'users'>, Doc<'lessons'>[]>();
    for (const lesson of kept)
      byTeacher.set(lesson.teacherId, [...(byTeacher.get(lesson.teacherId) ?? []), lesson]);
    const packages = await ctx.db
      .query('packages')
      .withIndex('by_student', (q) => q.eq('studentId', user._id))
      .collect();

    const config = r2Config();
    const out = [];
    for (const [teacherId, rows] of byTeacher) {
      const profile = await ctx.db
        .query('teacherProfiles')
        .withIndex('by_user', (q) => q.eq('userId', teacherId))
        .unique();
      const teacher = await ctx.db.get(teacherId);
      if (!profile || !teacher) continue;
      const upcoming = rows.filter((l) => l.startsAt > now).sort((a, b) => a.startsAt - b.startsAt);
      const past = rows.filter((l) => l.startsAt <= now).sort((a, b) => b.startsAt - a.startsAt);
      const pkg = packages.find((p) => p.teacherId === teacherId && p.status === 'active');
      const single = profile.prices.lesson25 ?? profile.prices.lesson50;
      out.push({
        teacherId,
        profileId: profile._id,
        displayName: teacher.displayName,
        photoUrl: await publicReadUrl(config, profile.photoKey),
        headline: profile.headline,
        type: profile.type,
        languages: profile.teachingLanguages.map((entry) => entry.code),
        lessonCount: rows.length,
        firstLessonAt: past.at(-1)?.startsAt ?? upcoming[0]?.startsAt ?? null,
        nextLessonAt: upcoming[0]?.startsAt ?? null,
        lastLessonAt: past[0]?.startsAt ?? null,
        // The single price, for "9 credits per 25 min" when there is no package.
        lessonPrice:
          single === undefined
            ? null
            : {
                cents: single,
                minutes: profile.prices.lesson25 !== undefined ? 25 : 50,
              },
        package: pkg
          ? {
              size: pkg.size,
              lessonsLeft: pkg.size - pkg.lessonsUsed,
              durationMin: pkg.durationMin,
              expiresAt: effectiveExpiry(pkg),
            }
          : null,
      });
    }
    return out.sort(
      (a, b) => (b.nextLessonAt ?? b.lastLessonAt ?? 0) - (a.nextLessonAt ?? a.lastLessonAt ?? 0),
    );
  },
});

// --- The call: room opens, room closes (plan/03, plan/05) ---

/**
 * Joins the room. The first person in moves a confirmed lesson to `live` and schedules the room to
 * close at the end plus the grace. The join counts as the first attendance ping.
 */
export const joinRoom = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson, side } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'confirmed' && lesson.status !== 'live') throw lessonError('ROOM_CLOSED');
    const now = Date.now();
    const { window } = await windowOf(ctx, lesson);
    if (now < window.opensAt) throw lessonError('ROOM_NOT_OPEN');
    if (now >= window.closesAt) throw lessonError('ROOM_CLOSED');
    if (lesson.status === 'confirmed') {
      await ctx.db.patch(lessonId, {
        status: 'live',
        revision: (lesson.revision ?? 0) + 1,
      });
      await ctx.scheduler.runAt(window.closesAt, internal.lessons.closeRoom, { lessonId });
    }
    const current = (await ctx.db.get(lessonId)) ?? lesson;
    await recordPing(ctx, current, side, now);
    await ctx.db.insert('attendanceEvents', { lessonId, userId: user._id, type: 'join', at: now });
    return { closesAt: window.closesAt };
  },
});

/**
 * Closes the room: the lesson goes to `awaiting_confirmation`, `endedAt` records when, and the
 * attendance is folded into `verified`. Auto-confirm waits 24 h after a verified lesson and 72 h
 * after an unverified one. Money does not move here; confirming, the clock or an issue does.
 */
async function closeOne(ctx: MutationCtx, lesson: Doc<'lessons'>, now: number) {
  const attendance = await attendanceOf(ctx, lesson);
  // Anyone still connected stops counting at their last ping.
  const settled = {
    teacher: { ...attendance.teacher, segmentStart: undefined, lastPingAt: undefined },
    student: { ...attendance.student, segmentStart: undefined, lastPingAt: undefined },
    bothConnectedMs: attendance.bothConnectedMs,
  };
  const policy = await getPolicy(ctx);
  const verified = isVerified(settled, lesson, policy.call);
  await saveAttendance(ctx, lesson, settled);
  await ctx.db.patch(lesson._id, {
    status: 'awaiting_confirmation',
    endedAt: now,
    verified,
    autoConfirmAt: autoConfirmAtFor(lesson.endsAt, verified, policy.completion),
    revision: (lesson.revision ?? 0) + 1,
  });
  const teacher = await ctx.db.get(lesson.teacherId);
  await notify(
    ctx,
    lesson.studentId,
    'lesson_ended',
    { lessonId: lesson._id },
    { name: teacher?.displayName ?? '', startsAt: lesson.startsAt },
  );
  // A lesson the teacher took part in is recorded and its recording is due 24 h after the end
  // (plan/07); the row also exists for one the studio did not record, so the deadline applies.
  if (settled.teacher.connectedMs > 0) await ensureRecording(ctx, lesson);
}

/** The teacher ends the lesson; before `endsAt − 5 min` the studio asks first (plan/05). */
export const endLesson = mutation({
  args: { lessonId: v.id('lessons'), confirmed: v.optional(v.boolean()) },
  handler: async (ctx, { lessonId, confirmed }) => {
    const user = await requireRole(ctx, 'teacher');
    const lesson = await loadLesson(ctx, lessonId);
    if (lesson.teacherId !== user._id) throw lessonError('FORBIDDEN');
    if (lesson.status !== 'live') throw lessonError('WRONG_STATUS');
    const now = Date.now();
    if (endNeedsConfirm(now, lesson.endsAt) && confirmed !== true) {
      throw lessonError('CONFIRM_REQUIRED');
    }
    await closeOne(ctx, lesson, now);
  },
});

async function closeIfDue(ctx: MutationCtx, lessonId: Id<'lessons'>): Promise<boolean> {
  const lesson = await ctx.db.get(lessonId);
  if (!lesson || (lesson.status !== 'live' && lesson.status !== 'confirmed')) return false;
  const now = Date.now();
  const { window } = await windowOf(ctx, lesson);
  if (now < window.closesAt) return false;
  await closeOne(ctx, lesson, now);
  return true;
}

/** Scheduled by the first join to fire at the end plus the grace. */
export const closeRoom = internalMutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    await closeIfDue(ctx, lessonId);
  },
});

/**
 * Safety net for `closeRoom`, and the way a confirmed lesson nobody joined reaches
 * `awaiting_confirmation` once its slot is over (plan/03 "No-shows").
 */
export const closeDueRooms = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    let closed = 0;
    for (const status of ['live', 'confirmed'] as const) {
      const due = await ctx.db
        .query('lessons')
        .withIndex('by_status_endsAt', (q) => q.eq('status', status).lte('endsAt', now))
        .take(100);
      for (const lesson of due) if (await closeIfDue(ctx, lesson._id)) closed++;
    }
    return closed;
  },
});

// --- After the lesson: confirm, rate, absence, auto-confirm (plan/03) ---

/**
 * The student confirms the lesson, with a private rating if they like (rating it confirms it too,
 * `ratings.rate`). The teacher is paid: commission to the platform, the holdback set aside, the
 * rest to the wallet.
 */
export const confirm = mutation({
  args: { lessonId: v.id('lessons'), stars: v.optional(v.number()) },
  handler: async (ctx, { lessonId, stars }) => {
    const user = await requireRole(ctx, 'student');
    const lesson = await loadLesson(ctx, lessonId);
    if (lesson.studentId !== user._id) throw lessonError('FORBIDDEN');
    if (lesson.status !== 'awaiting_confirmation') throw lessonError('WRONG_STATUS');
    if (stars !== undefined) await saveRating(ctx, lesson, stars);
    await completeLesson(ctx, lesson, 'student');
  },
});

/**
 * "Mark student absent" (the teacher) or "Teacher didn't come" (the student), from 15 minutes
 * after the start while the other side has never joined. A student no-show pays the teacher as
 * if the lesson happened; a teacher no-show refunds the student in full and counts against the
 * teacher's reliability (plan/03 "No-shows").
 */
export const reportAbsence = mutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const lesson = await loadLesson(ctx, lessonId);
    const side = sideOf(lesson, user);
    if (lesson.status !== 'confirmed' && lesson.status !== 'live')
      throw lessonError('WRONG_STATUS');
    const now = Date.now();
    const policy = await getPolicy(ctx);
    if (now < absenceReportableFrom(lesson.startsAt, policy.completion)) {
      throw lessonError('TOO_EARLY');
    }
    const attendance = await attendanceOf(ctx, lesson);
    const absent = side === 'teacher' ? attendance.student : attendance.teacher;
    if (absent.joinedAt !== undefined || absent.connectedMs > 0) throw lessonError('JOINED');

    if (side === 'teacher') {
      // The student never came: the teacher is paid, and a recording of the wait is still due.
      await ctx.db.patch(lessonId, { endedAt: now });
      await completeLesson(ctx, { ...lesson, endedAt: now }, 'no_show', {
        status: 'no_show_student',
        notifyTeacher: false,
      });
      await notify(
        ctx,
        lesson.studentId,
        'lesson_no_show',
        { lessonId },
        { name: user.displayName, startsAt: lesson.startsAt },
      );
    } else {
      await refundTeacherAbsence(ctx, lesson, user._id);
      await notify(
        ctx,
        lesson.teacherId,
        'lesson_no_show',
        { lessonId },
        { name: user.displayName, startsAt: lesson.startsAt },
      );
    }
  },
});

/**
 * Every 10 minutes: a lesson whose auto-confirm time has come and that has no open issue (an
 * issue moves it to `in_issue`) is settled. A lesson the teacher never joined is refunded to the
 * student instead of paid (plan/09 M13); everything else is confirmed and the teacher is paid.
 */
export const autoConfirmDue = internalMutation({
  args: {},
  handler: async (ctx) => {
    const now = Date.now();
    const due = await ctx.db
      .query('lessons')
      .withIndex('by_status_autoConfirmAt', (q) =>
        q.eq('status', 'awaiting_confirmation').lte('autoConfirmAt', now),
      )
      .take(100);
    let settled = 0;
    for (const lesson of due) {
      const attendance = await attendanceOf(ctx, lesson);
      const teacherCame =
        attendance.teacher.joinedAt !== undefined || attendance.teacher.connectedMs > 0;
      if (teacherCame) {
        await completeLesson(ctx, lesson, 'auto');
      } else {
        await refundTeacherAbsence(ctx, lesson);
        await notify(
          ctx,
          lesson.studentId,
          'lesson_no_show',
          { lessonId: lesson._id },
          { name: '', startsAt: lesson.startsAt },
        );
      }
      settled += 1;
    }
    return settled;
  },
});
