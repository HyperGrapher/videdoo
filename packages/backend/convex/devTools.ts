import { ConvexError, v } from 'convex/values';
import { accountKeys } from '@videdoo/shared';
import type { Id } from './_generated/dataModel';
import { createDesktopLink } from './desktopAuth';
import { attendanceOf } from './lib/callOps';
import { checkLedgerIntegrity, postTransaction } from './lib/ledger';
import {
  internalAction,
  internalMutation,
  internalQuery,
  type MutationCtx,
} from './_generated/server';
import { sendViaResend } from './emails';
import { renderEmail } from './lib/email';
import { presign, r2Config, uploadUrl } from './lib/r2';
import {
  abortMultipartUpload,
  completeMultipartUpload,
  createMultipartUpload,
  headObjectSize,
  presignUploadPart,
} from './lib/r2Multipart';
import { roleValidator } from './lib/validators';
import { newFeedToken } from './users';

// Internal functions: not callable from the browser, only with a deploy key
// (`npx convex run devTools:setRoles ...`). Used by the e2e tests, which cannot click through
// the Convex dashboard. Granting admin by hand in the dashboard stays the real process.
//
// These functions grant roles and rewrite ledger history, and they are deployed everywhere, so
// every handler first calls `assertDevTools`: they only run where `DEV_TOOLS=on` is set (the dev
// deployment, never production; docs/plan/01).

export function assertDevTools(env: Record<string, string | undefined> = process.env): void {
  if (env['DEV_TOOLS'] !== 'on') throw new ConvexError({ code: 'DISABLED' });
}

/**
 * An account that has no Clerk user behind it (`clerkId` is any string you choose), for tests that
 * sign in some other way, such as the desktop app's code exchange. Does nothing when it exists.
 */
export const createUser = internalMutation({
  args: { clerkId: v.string(), displayName: v.string() },
  handler: async (ctx, { clerkId, displayName }) => {
    assertDevTools();
    const existing = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (existing) return existing._id;
    return await ctx.db.insert('users', {
      clerkId,
      email: `delivered+${clerkId}@resend.dev`,
      displayName,
      roles: ['student'],
      uiLanguage: 'en',
      timeZone: 'Europe/Istanbul',
      displayCurrency: 'USD',
      birthDateConfirmed18: true,
      learning: [],
      calendarFeedToken: newFeedToken(),
      status: 'active',
      createdAt: Date.now(),
    });
  },
});

/**
 * A teacher application for an account (a draft; `passedTechCheck` also stores a passing tech
 * check), so tests can reach the tech check and the wizard's review step without filling it in.
 */
export const seedApplication = internalMutation({
  args: { clerkId: v.string(), passedTechCheck: v.optional(v.boolean()) },
  handler: async (ctx, { clerkId, passedTechCheck }) => {
    assertDevTools();
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    const now = Date.now();
    const techCheck = passedTechCheck
      ? { passedAt: now, uploadMbps: 12.5, turnOk: true }
      : undefined;
    const existing = await ctx.db
      .query('teacherApplications')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, { techCheck, updatedAt: now });
    } else {
      await ctx.db.insert('teacherApplications', {
        userId: user._id,
        status: 'draft',
        techCheck,
        createdAt: now,
        updatedAt: now,
      });
    }
    return true;
  },
});

export const setRoles = internalMutation({
  args: { clerkId: v.string(), roles: v.array(roleValidator) },
  handler: async (ctx, { clerkId, roles }) => {
    assertDevTools();
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    await ctx.db.patch(user._id, { roles });
    return true;
  },
});

/**
 * Turns an existing account into a listed teacher with a sample profile (no uploaded files), so
 * e2e tests can look at search and profile pages without going through the application.
 */
export const makeTeacher = internalMutation({
  args: {
    clerkId: v.string(),
    headline: v.string(),
    lesson25Cents: v.number(),
    lesson50Cents: v.number(),
    /** Open all day, every day (a schedule for tests); otherwise no availability is set. */
    alwaysAvailable: v.optional(v.boolean()),
    instantBooking: v.optional(v.boolean()),
    trial25Cents: v.optional(v.number()),
    minNoticeMinutes: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertDevTools();
    const { clerkId, headline, lesson25Cents, lesson50Cents } = args;
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    const existing = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (existing) await ctx.db.delete(existing._id);
    const about = Array.from({ length: 70 }, (_, i) => `word${i}`).join(' ');
    await ctx.db.insert('teacherProfiles', {
      userId: user._id,
      type: 'community',
      teachingLanguages: [{ code: 'tr', level: 'native' }],
      spokenLanguages: [{ code: 'en', level: 'C1' }],
      headline,
      about,
      searchText: `${headline}\n${about}`,
      introVideoKey: `seed/${user._id}/intro.mp4`,
      photoKey: `seed/${user._id}/photo.png`,
      specialties: ['conversation'],
      timeZone: user.timeZone,
      minNoticeMinutes: args.minNoticeMinutes ?? 120,
      bufferMinutes: 10,
      instantBooking: args.instantBooking ?? false,
      prices: {
        lesson25: lesson25Cents,
        lesson50: lesson50Cents,
        ...(args.trial25Cents !== undefined ? { trial25: args.trial25Cents } : {}),
      },
      packageDiscounts: { pack5: 5, pack10: 10 },
      offersTrial: args.trial25Cents !== undefined,
      visible: true,
      listed: true,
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
      registeredAt: Date.now(),
    });
    if (!user.roles.includes('teacher')) {
      await ctx.db.patch(user._id, { roles: [...user.roles, 'teacher'] });
    }
    const oldRules = await ctx.db
      .query('availabilityRules')
      .withIndex('by_teacher', (q) => q.eq('teacherId', user._id))
      .collect();
    for (const rule of oldRules) await ctx.db.delete(rule._id);
    if (args.alwaysAvailable) {
      for (let weekday = 0; weekday < 7; weekday++) {
        await ctx.db.insert('availabilityRules', {
          teacherId: user._id,
          weekday,
          startMinute: 0,
          endMinute: 1440,
        });
      }
    }
    return true;
  },
});

/**
 * Removes every ledger transaction that touches one of the user's wallets, undoing its effect on
 * the other accounts (e.g. `clearing:simulated`), so the books still balance. Test users only.
 */
async function purgeWalletLedger(ctx: MutationCtx, userId: Id<'users'>) {
  const walletKeys = [accountKeys.studentWallet(userId), accountKeys.teacherWallet(userId)];
  const transactionIds = new Set<Id<'ledgerTransactions'>>();

  // The user's lessons and packages (as student or teacher), their escrow and package accounts.
  const lessons = [
    ...(await ctx.db
      .query('lessons')
      .withIndex('by_student_startsAt', (q) => q.eq('studentId', userId))
      .collect()),
    ...(await ctx.db
      .query('lessons')
      .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', userId))
      .collect()),
  ];
  const packages = [
    ...(await ctx.db
      .query('packages')
      .withIndex('by_student', (q) => q.eq('studentId', userId))
      .collect()),
    ...(await ctx.db
      .query('packages')
      .withIndex('by_teacher', (q) => q.eq('teacherId', userId))
      .collect()),
  ];
  for (const lesson of lessons) {
    const rows = await ctx.db
      .query('ledgerTransactions')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of rows) transactionIds.add(row._id);
    walletKeys.push(accountKeys.escrow(lesson._id), accountKeys.holdback(lesson._id));
  }
  for (const pkg of packages) {
    const rows = await ctx.db
      .query('ledgerTransactions')
      .withIndex('by_package', (q) => q.eq('packageId', pkg._id))
      .collect();
    for (const row of rows) transactionIds.add(row._id);
    walletKeys.push(accountKeys.package(pkg._id));
  }
  const payouts = await ctx.db
    .query('payouts')
    .withIndex('by_teacher_requestedAt', (q) => q.eq('teacherId', userId))
    .collect();
  for (const payout of payouts) {
    const rows = await ctx.db
      .query('ledgerTransactions')
      .withIndex('by_payout', (q) => q.eq('payoutId', payout._id))
      .collect();
    for (const row of rows) transactionIds.add(row._id);
    walletKeys.push(accountKeys.payout(payout._id));
    await ctx.db.delete(payout._id);
  }
  for (const lesson of lessons) {
    const signals = await ctx.db
      .query('signals')
      .withIndex('by_lesson_to_createdAt', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of signals) await ctx.db.delete(row._id);
    const events = await ctx.db
      .query('attendanceEvents')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of events) await ctx.db.delete(row._id);
    const chat = await ctx.db
      .query('lessonChat')
      .withIndex('by_lesson_at', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of chat) await ctx.db.delete(row._id);
    const issues = await ctx.db
      .query('issues')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of issues) await ctx.db.delete(row._id);
    const ratings = await ctx.db
      .query('lessonRatings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of ratings) await ctx.db.delete(row._id);
    const recordings = await ctx.db
      .query('recordings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
      .collect();
    for (const row of recordings) await ctx.db.delete(row._id);
    await ctx.db.delete(lesson._id);
  }
  const reviews = [
    ...(await ctx.db
      .query('reviews')
      .withIndex('by_pair', (q) => q.eq('studentId', userId))
      .collect()),
    ...(await ctx.db
      .query('reviews')
      .withIndex('by_teacher_status', (q) => q.eq('teacherId', userId))
      .collect()),
  ];
  for (const row of reviews) await ctx.db.delete(row._id);
  for (const pkg of packages) await ctx.db.delete(pkg._id);
  const decks = await ctx.db
    .query('slideDecks')
    .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', userId))
    .collect();
  for (const row of decks) await ctx.db.delete(row._id);
  const notices = await ctx.db
    .query('notifications')
    .withIndex('by_user_createdAt', (q) => q.eq('userId', userId))
    .collect();
  for (const row of notices) await ctx.db.delete(row._id);
  // Conversations with their messages, blocks and reports.
  const conversations = [
    ...(await ctx.db
      .query('conversations')
      .withIndex('by_student', (q) => q.eq('studentId', userId))
      .collect()),
    ...(await ctx.db
      .query('conversations')
      .withIndex('by_teacher', (q) => q.eq('teacherId', userId))
      .collect()),
  ];
  for (const conversation of conversations) {
    const messages = await ctx.db
      .query('messages')
      .withIndex('by_conversation_createdAt', (q) => q.eq('conversationId', conversation._id))
      .collect();
    for (const message of messages) await ctx.db.delete(message._id);
    await ctx.db.delete(conversation._id);
  }
  const blocks = [
    ...(await ctx.db
      .query('blocks')
      .withIndex('by_blocker_blocked', (q) => q.eq('blockerId', userId))
      .collect()),
    ...(await ctx.db
      .query('blocks')
      .withIndex('by_blocked', (q) => q.eq('blockedId', userId))
      .collect()),
  ];
  for (const row of blocks) await ctx.db.delete(row._id);
  const reports = await ctx.db.query('reports').order('desc').take(500);
  for (const row of reports) {
    if (row.reporterId === userId || row.targetUserId === userId) await ctx.db.delete(row._id);
  }
  for (const table of ['availabilityRules', 'availabilityExceptions'] as const) {
    const rows =
      table === 'availabilityRules'
        ? await ctx.db
            .query('availabilityRules')
            .withIndex('by_teacher', (q) => q.eq('teacherId', userId))
            .collect()
        : await ctx.db
            .query('availabilityExceptions')
            .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', userId))
            .collect();
    for (const row of rows) await ctx.db.delete(row._id);
  }
  for (const key of walletKeys) {
    const entries = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_account_createdAt', (q) => q.eq('accountKey', key))
      .collect();
    for (const entry of entries) transactionIds.add(entry.transactionId);
  }

  for (const transactionId of transactionIds) {
    const entries = await ctx.db
      .query('ledgerEntries')
      .withIndex('by_transaction', (q) => q.eq('transactionId', transactionId))
      .collect();
    for (const entry of entries) {
      const account = await ctx.db
        .query('ledgerAccounts')
        .withIndex('by_key', (q) => q.eq('key', entry.accountKey))
        .unique();
      if (account) {
        await ctx.db.patch(account._id, { balanceCents: account.balanceCents - entry.amountCents });
      }
      await ctx.db.delete(entry._id);
    }
    await ctx.db.delete(transactionId);
  }

  for (const key of walletKeys) {
    const account = await ctx.db
      .query('ledgerAccounts')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    if (account) await ctx.db.delete(account._id);
  }
}

/**
 * Gives a test account credits in its wallet from `platform:promo` (an `admin_adjust` transaction
 * with a key per call), so the payout and ledger pages can be tried without a whole lesson.
 */
export const creditWallet = internalMutation({
  args: { clerkId: v.string(), cents: v.number(), key: v.string() },
  handler: async (ctx, { clerkId, cents, key }) => {
    assertDevTools();
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return null;
    const { transactionId } = await postTransaction(ctx, {
      type: 'admin_adjust',
      idempotencyKey: `dev_credit:${user._id}:${key}`,
      actorId: user._id,
      reason: 'dev credit',
      entries: [
        { accountKey: accountKeys.teacherWallet(user._id), amountCents: cents },
        { accountKey: accountKeys.platformPromo, amountCents: -cents },
      ],
    });
    return transactionId;
  },
});

/**
 * A confirmed lesson between two accounts without a booking or any money, so a studio and a
 * student room can be connected for testing (plan/05 "Screen-share-only mode"). It starts
 * `startsInMin` minutes from now (negative: already running); the room is open from 10 min before.
 */
export const createTestLesson = internalMutation({
  args: {
    teacherClerkId: v.string(),
    studentClerkId: v.string(),
    startsInMin: v.optional(v.number()),
    durationMin: v.optional(v.union(v.literal(25), v.literal(50))),
  },
  handler: async (ctx, args) => {
    assertDevTools();
    const find = async (clerkId: string) =>
      await ctx.db
        .query('users')
        .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
        .unique();
    const teacher = await find(args.teacherClerkId);
    const student = await find(args.studentClerkId);
    if (!teacher || !student) return null;
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', teacher._id))
      .unique();
    if (!profile) return null;
    const durationMin = args.durationMin ?? 25;
    const startsAt = Date.now() + (args.startsInMin ?? 2) * 60_000;
    const lessonId = await ctx.db.insert('lessons', {
      teacherId: teacher._id,
      studentId: student._id,
      teacherProfileId: profile._id,
      language: 'tr',
      kind: 'single',
      durationMin,
      startsAt,
      endsAt: startsAt + durationMin * 60_000,
      priceCents: 0,
      commissionRateBp: 0,
      status: 'confirmed',
      acceptedAt: Date.now(),
      revision: 1,
      createdAt: Date.now(),
    });
    return lessonId;
  },
});

/**
 * A paid lesson for the pages after a lesson (M13): the student's credits are in escrow and the
 * lesson is waiting for confirmation (the default) or confirmed and already started.
 */
export const seedPaidLesson = internalMutation({
  args: {
    teacherClerkId: v.string(),
    studentClerkId: v.string(),
    priceCents: v.optional(v.number()),
    /** `awaiting_confirmation` (ended an hour ago, verified), `completed` (no money moves) or `confirmed` (started `startedAgoMin` ago). */
    status: v.optional(
      v.union(v.literal('awaiting_confirmation'), v.literal('confirmed'), v.literal('completed')),
    ),
    startedAgoMin: v.optional(v.number()),
  },
  handler: async (ctx, args) => {
    assertDevTools();
    const find = async (clerkId: string) =>
      await ctx.db
        .query('users')
        .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
        .unique();
    const teacher = await find(args.teacherClerkId);
    const student = await find(args.studentClerkId);
    if (!teacher || !student) return null;
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', teacher._id))
      .unique();
    if (!profile) return null;
    const priceCents = args.priceCents ?? 2000;
    const now = Date.now();
    const status = args.status ?? 'awaiting_confirmation';
    const startsAt =
      status === 'confirmed' ? now - (args.startedAgoMin ?? 20) * 60_000 : now - 2 * 60 * 60_000;
    const endsAt = startsAt + 50 * 60_000;
    const lessonId = await ctx.db.insert('lessons', {
      teacherId: teacher._id,
      studentId: student._id,
      teacherProfileId: profile._id,
      language: 'tr',
      kind: 'single',
      durationMin: 50,
      startsAt,
      endsAt,
      priceCents,
      commissionRateBp: 2100,
      status,
      acceptedAt: now,
      revision: 1,
      createdAt: now,
      ...(status === 'awaiting_confirmation'
        ? { endedAt: endsAt, verified: true, autoConfirmAt: now + 24 * 60 * 60_000 }
        : {}),
      ...(status === 'completed'
        ? { endedAt: endsAt, verified: true, completedAt: now, completedBy: 'student' as const }
        : {}),
    });
    await postTransaction(ctx, {
      type: 'topup',
      idempotencyKey: `seed-topup:${lessonId}`,
      entries: [
        { accountKey: accountKeys.clearingSimulated, amountCents: -priceCents },
        { accountKey: accountKeys.studentWallet(student._id), amountCents: priceCents },
      ],
    });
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
    return lessonId;
  },
});

/** The money after a lesson: the three balances a test compares, and whether the books balance. */
export const lessonMoney = internalMutation({
  args: { lessonId: v.string(), teacherClerkId: v.string(), studentClerkId: v.string() },
  handler: async (ctx, args) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', args.lessonId);
    const teacher = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', args.teacherClerkId))
      .unique();
    const student = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', args.studentClerkId))
      .unique();
    if (!lessonId || !teacher || !student) return null;
    const balance = async (key: string) =>
      (
        await ctx.db
          .query('ledgerAccounts')
          .withIndex('by_key', (q) => q.eq('key', key))
          .unique()
      )?.balanceCents ?? 0;
    const lesson = await ctx.db.get(lessonId);
    const integrity = await checkLedgerIntegrity(ctx);
    return {
      status: lesson?.status ?? null,
      escrow: await balance(accountKeys.escrow(lessonId)),
      teacher: await balance(accountKeys.teacherWallet(teacher._id)),
      student: await balance(accountKeys.studentWallet(student._id)),
      holdback: await balance(accountKeys.holdback(lessonId)),
      balanced:
        integrity.unbalancedTransactions.length === 0 &&
        integrity.wrongBalances.length === 0 &&
        integrity.illegalNegatives.length === 0,
    };
  },
});

/** What a call test needs to check about a lesson: status, attendance and the connection events. */
export const lessonInfo = internalQuery({
  args: { lessonId: v.string() },
  handler: async (ctx, { lessonId: rawId }) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    const lesson = lessonId ? await ctx.db.get(lessonId) : null;
    if (!lessonId || !lesson) return null;
    const events = await ctx.db
      .query('attendanceEvents')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
      .collect();
    return {
      status: lesson.status,
      startsAt: lesson.startsAt,
      endsAt: lesson.endsAt,
      endedAt: lesson.endedAt ?? null,
      verified: lesson.verified ?? null,
      autoConfirmAt: lesson.autoConfirmAt ?? null,
      attendance: (await attendanceOf(ctx, lesson)) ?? null,
      events: events.map((event) => ({ userId: event.userId, type: event.type, at: event.at })),
    };
  },
});

/**
 * A real multipart upload against the deployment's R2 bucket with the same code the recording
 * upload uses: start, two presigned `UploadPart` PUTs (5 MiB and a short last part), complete,
 * check the size, abort a second upload, delete the object. For `npx convex run` by hand.
 */
export const r2MultipartProbe = internalAction({
  args: {},
  handler: async () => {
    assertDevTools();
    const config = r2Config();
    if (!config) return { ok: false, step: 'R2 is not configured' };
    const key = `recordings/probe/${Date.now()}.bin`;
    const first = new Uint8Array(5 * 1024 * 1024).fill(7);
    const last = new Uint8Array(1000).fill(9);
    let step = 'create';
    try {
      const uploadId = await createMultipartUpload(config, key);
      const parts: { n: number; etag: string }[] = [];
      for (const [index, body] of [first, last].entries()) {
        step = `part ${index + 1}`;
        const url = await presignUploadPart(config, key, uploadId, index + 1);
        const response = await fetch(url, { method: 'PUT', body });
        if (!response.ok) return { ok: false, step, status: response.status };
        const etag = response.headers.get('etag');
        if (!etag) return { ok: false, step: `${step}: no ETag header` };
        parts.push({ n: index + 1, etag });
      }
      step = 'complete';
      await completeMultipartUpload(config, key, uploadId, parts);
      step = 'head';
      const size = await headObjectSize(config, key);
      // A second upload that is abandoned: abort must work too.
      step = 'abort';
      const other = await createMultipartUpload(config, `${key}.abandoned`);
      await abortMultipartUpload(config, `${key}.abandoned`, other);
      step = 'delete';
      const del = await fetch(
        await presign(config, key, { method: 'DELETE', expiresSeconds: 60 }),
        {
          method: 'DELETE',
        },
      );
      return {
        ok: size === first.length + last.length && del.ok,
        size,
        expected: first.length + last.length,
        deleted: del.ok,
      };
    } catch (error) {
      return { ok: false, step, message: String(error).slice(0, 200) };
    }
  },
});

/** What a recording test needs to check: the row `markStarted` wrote. */
export const recordingInfo = internalQuery({
  args: { lessonId: v.string() },
  handler: async (ctx, { lessonId: rawId }) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    if (!lessonId) return null;
    const row = await ctx.db
      .query('recordings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
      .unique();
    return row
      ? { status: row.status, startedAt: row.startedAt ?? null, dueAt: row.dueAt, late: row.late }
      : null;
  },
});

/**
 * A lesson the teacher held and its recording row, for tests of the upload banner and the
 * deadline job: the lesson is over and the recording is due `dueInMin` minutes from now.
 */
export const seedRecording = internalMutation({
  args: { lessonId: v.string(), dueInMin: v.number() },
  handler: async (ctx, { lessonId: rawId, dueInMin }) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    if (!lessonId) return null;
    const lesson = await ctx.db.get(lessonId);
    if (!lesson) return null;
    const now = Date.now();
    await ctx.db.patch(lessonId, { status: 'awaiting_confirmation', endedAt: now });
    const existing = await ctx.db
      .query('recordings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
      .unique();
    const dueAt = now + dueInMin * 60_000;
    if (existing) {
      await ctx.db.patch(existing._id, { dueAt, status: 'pending' });
      return existing._id;
    }
    return await ctx.db.insert('recordings', {
      lessonId,
      teacherId: lesson.teacherId,
      studentId: lesson.studentId,
      status: 'pending',
      dueAt,
      late: false,
    });
  },
});

/**
 * A lesson that is over with a ready recording (for the playback tests): the file is not in R2, the
 * tests serve it themselves. `startedAt` is the wall-clock time of the first recorded frame.
 */
export const seedReadyRecording = internalMutation({
  args: {
    lessonId: v.string(),
    startedAt: v.number(),
    durationSec: v.number(),
    /** Days until the recording expires (default 7, the retention). */
    expiresInDays: v.optional(v.number()),
  },
  handler: async (ctx, { lessonId: rawId, startedAt, durationSec, expiresInDays }) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    const lesson = lessonId ? await ctx.db.get(lessonId) : null;
    if (!lessonId || !lesson) return null;
    const now = Date.now();
    await ctx.db.patch(lessonId, { status: 'awaiting_confirmation', endedAt: now });
    const fields = {
      status: 'ready' as const,
      startedAt,
      durationSec,
      late: false,
      dueAt: now + 24 * 60 * 60_000,
      r2Key: `recordings/2026/12/${lessonId}.mp4`,
      bytesTotal: 1000,
      bytesUploaded: 1000,
      uploadedAt: now,
      expiresAt: now + (expiresInDays ?? 7) * 24 * 60 * 60_000,
    };
    const existing = await ctx.db
      .query('recordings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
      .unique();
    if (existing) {
      await ctx.db.patch(existing._id, fields);
      return existing._id;
    }
    return await ctx.db.insert('recordings', {
      lessonId,
      teacherId: lesson.teacherId,
      studentId: lesson.studentId,
      ...fields,
    });
  },
});

/** Saved chat messages with chosen times, so tests can check their place in a recording. */
export const seedChat = internalMutation({
  args: {
    lessonId: v.string(),
    messages: v.array(
      v.object({
        author: v.union(v.literal('teacher'), v.literal('student')),
        text: v.string(),
        at: v.number(),
      }),
    ),
  },
  handler: async (ctx, { lessonId: rawId, messages }) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    const lesson = lessonId ? await ctx.db.get(lessonId) : null;
    if (!lessonId || !lesson) return 0;
    for (const [index, message] of messages.entries()) {
      await ctx.db.insert('lessonChat', {
        lessonId,
        authorId: message.author === 'teacher' ? lesson.teacherId : lesson.studentId,
        clientId: `seed-${index}-${message.at}`,
        text: message.text,
        blockedContent: false,
        at: message.at,
      });
    }
    return messages.length;
  },
});

/** Moves a test lesson in time so the room timer and the close can be tried without waiting. */
export const shiftTestLesson = internalMutation({
  args: {
    lessonId: v.string(),
    startsInMin: v.number(),
    /** For tests of the pages after a lesson (notes, saved chat): pretend the lesson ended. */
    status: v.optional(v.union(v.literal('awaiting_confirmation'), v.literal('completed'))),
  },
  handler: async (ctx, { lessonId: rawId, startsInMin, status }) => {
    assertDevTools();
    const lessonId = ctx.db.normalizeId('lessons', rawId);
    const lesson = lessonId ? await ctx.db.get(lessonId) : null;
    if (!lessonId || !lesson) return false;
    const startsAt = Date.now() + startsInMin * 60_000;
    await ctx.db.patch(lessonId, {
      startsAt,
      endsAt: startsAt + lesson.durationMin * 60_000,
      ...(status ? { status } : {}),
    });
    return true;
  },
});

export const deleteCampaignsNamed = internalMutation({
  args: { name: v.string() },
  handler: async (ctx, { name }) => {
    assertDevTools();
    const rows = await ctx.db.query('commissionCampaigns').collect();
    let removed = 0;
    for (const row of rows) {
      if (row.name !== name) continue;
      await ctx.db.delete(row._id);
      removed++;
    }
    return removed;
  },
});

export const deleteUser = internalMutation({
  args: { clerkId: v.string() },
  handler: async (ctx, { clerkId }) => {
    assertDevTools();
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return false;
    await purgeWalletLedger(ctx, user._id);
    // Teacher application, profile and audit rows of test accounts. The uploaded files in R2 are
    // not removed here.
    const application = await ctx.db
      .query('teacherApplications')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (application) await ctx.db.delete(application._id);
    const profile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', user._id))
      .unique();
    if (profile) await ctx.db.delete(profile._id);
    const uploads = await ctx.db
      .query('uploads')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id))
      .collect();
    for (const row of uploads) await ctx.db.delete(row._id);
    const audit = await ctx.db.query('auditLog').order('desc').take(500);
    for (const row of audit) {
      if (
        row.actorId === user._id ||
        (row.data as { userId?: string } | undefined)?.userId === user._id
      ) {
        await ctx.db.delete(row._id);
      }
    }
    await ctx.db.delete(user._id);
    return true;
  },
});

/**
 * The one-time code the web sign-in page would make for this account, so e2e tests can start the
 * desktop app's sign-in without a browser (`videdoo://auth?code=…`).
 */
export const desktopLinkFor = internalMutation({
  args: { clerkId: v.string(), challenge: v.string() },
  handler: async (ctx, { clerkId, challenge }) => {
    assertDevTools();
    const user = await ctx.db
      .query('users')
      .withIndex('by_clerkId', (q) => q.eq('clerkId', clerkId))
      .unique();
    if (!user) return null;
    return await createDesktopLink(ctx, user, challenge);
  },
});

/**
 * Signed URLs for a throwaway object under `probe/`, to check the R2 configuration end to end
 * (e2e and `convex run devTools:r2Probe`). Returns null when R2 is not configured.
 */
export const r2Probe = internalMutation({
  args: { name: v.string(), size: v.number() },
  handler: async (_ctx, { name, size }) => {
    assertDevTools();
    const config = r2Config();
    if (!config) return null;
    const key = `probe/${name}`;
    const put = await uploadUrl(config, key, 'text/plain', size);
    return {
      key,
      put,
      get: await presign(config, key, { method: 'GET', expiresSeconds: 300 }),
      delete: await presign(config, key, { method: 'DELETE', expiresSeconds: 300 }),
    };
  },
});

/**
 * Sends one real e-mail through Resend, to see that the key, sender and address work
 * (`npx convex run devTools:emailProbe '{"to":"delivered+probe@resend.dev"}'`). Resend's own
 * `delivered+label@resend.dev` addresses accept the mail without delivering it anywhere.
 */
export const emailProbe = internalAction({
  args: { to: v.string() },
  handler: async (_ctx, { to }): Promise<'sent' | 'skipped' | 'failed'> => {
    assertDevTools();
    const mail = renderEmail({
      language: 'en',
      recipientName: 'probe',
      subject: 'videdoo e-mail probe',
      lines: ['This is a test of the e-mail setup.'],
      buttonUrl: (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
      settingsUrl: (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, ''),
    });
    return await sendViaResend({ ...mail, to }, `probe-${Date.now()}`);
  },
});
