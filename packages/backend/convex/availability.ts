import { ConvexError, v } from 'convex/values';
import { DAY_MS, isValidTimeZone, validateRules, type AvailabilityRule } from '@videdoo/shared';
import type { Id } from './_generated/dataModel';
import { mutation, query, type QueryCtx } from './_generated/server';
import { requireRole } from './lib/auth';
import { getPolicy } from './lib/policy';
import { teacherFreeSlots } from './lib/schedule';

const MAX_RANGE_DAYS = 14;
const MAX_BUFFER_MINUTES = 120;
const MAX_EXCEPTIONS = 200;

async function ownProfile(ctx: Parameters<typeof requireRole>[0], userId: string) {
  const profile = await ctx.db
    .query('teacherProfiles')
    .withIndex('by_user', (q) => q.eq('userId', userId as never))
    .unique();
  if (!profile) throw new ConvexError({ code: 'NO_PROFILE' });
  return profile;
}

/** The signed-in teacher's schedule and booking settings. */
export const getMine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const profile = await ownProfile(ctx, user._id);
    const rules = await ctx.db
      .query('availabilityRules')
      .withIndex('by_teacher', (q) => q.eq('teacherId', user._id))
      .collect();
    const exceptions = await ctx.db
      .query('availabilityExceptions')
      .withIndex('by_teacher_startsAt', (q) =>
        q.eq('teacherId', user._id).gte('startsAt', Date.now() - DAY_MS),
      )
      .take(MAX_EXCEPTIONS);
    const policy = await getPolicy(ctx);
    return {
      timeZone: profile.timeZone,
      minNoticeMinutes: profile.minNoticeMinutes,
      bufferMinutes: profile.bufferMinutes,
      instantBooking: profile.instantBooking,
      noticeLimits: policy.booking.minNoticeMinutes,
      rules: rules
        .map(({ weekday, startMinute, endMinute }) => ({ weekday, startMinute, endMinute }))
        .sort((a, b) => a.weekday - b.weekday || a.startMinute - b.startMinute),
      exceptions: exceptions.map(({ _id, startsAt, endsAt, kind }) => ({
        _id,
        startsAt,
        endsAt,
        kind,
      })),
    };
  },
});

/** Saves the weekly rules and the booking settings together. */
export const save = mutation({
  args: {
    timeZone: v.string(),
    minNoticeMinutes: v.number(),
    bufferMinutes: v.number(),
    instantBooking: v.boolean(),
    rules: v.array(
      v.object({ weekday: v.number(), startMinute: v.number(), endMinute: v.number() }),
    ),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, 'teacher');
    const profile = await ownProfile(ctx, user._id);
    const policy = await getPolicy(ctx);
    const limits = policy.booking.minNoticeMinutes;

    if (!isValidTimeZone(args.timeZone)) throw new ConvexError({ code: 'INVALID_TIME_ZONE' });
    if (
      !Number.isInteger(args.minNoticeMinutes) ||
      args.minNoticeMinutes < limits.min ||
      args.minNoticeMinutes > limits.max
    ) {
      throw new ConvexError({ code: 'INVALID_NOTICE' });
    }
    if (
      !Number.isInteger(args.bufferMinutes) ||
      args.bufferMinutes < 0 ||
      args.bufferMinutes > MAX_BUFFER_MINUTES
    ) {
      throw new ConvexError({ code: 'INVALID_BUFFER' });
    }
    const problem = validateRules(args.rules as AvailabilityRule[]);
    if (problem) throw new ConvexError({ code: 'INVALID_RULES', detail: problem });

    const old = await ctx.db
      .query('availabilityRules')
      .withIndex('by_teacher', (q) => q.eq('teacherId', user._id))
      .collect();
    for (const rule of old) await ctx.db.delete(rule._id);
    for (const rule of args.rules)
      await ctx.db.insert('availabilityRules', { teacherId: user._id, ...rule });

    await ctx.db.patch(profile._id, {
      timeZone: args.timeZone,
      minNoticeMinutes: args.minNoticeMinutes,
      bufferMinutes: args.bufferMinutes,
      instantBooking: args.instantBooking,
    });
  },
});

export const addException = mutation({
  args: {
    startsAt: v.number(),
    endsAt: v.number(),
    kind: v.union(v.literal('unavailable'), v.literal('extra')),
  },
  handler: async (ctx, args) => {
    const user = await requireRole(ctx, 'teacher');
    await ownProfile(ctx, user._id);
    if (
      !Number.isFinite(args.startsAt) ||
      !Number.isFinite(args.endsAt) ||
      args.endsAt <= args.startsAt ||
      args.endsAt - args.startsAt > 31 * DAY_MS
    ) {
      throw new ConvexError({ code: 'INVALID_RANGE' });
    }
    const existing = await ctx.db
      .query('availabilityExceptions')
      .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', user._id))
      .take(MAX_EXCEPTIONS + 1);
    if (existing.length > MAX_EXCEPTIONS) throw new ConvexError({ code: 'TOO_MANY_EXCEPTIONS' });
    return await ctx.db.insert('availabilityExceptions', { teacherId: user._id, ...args });
  },
});

export const removeException = mutation({
  args: { exceptionId: v.id('availabilityExceptions') },
  handler: async (ctx, { exceptionId }) => {
    const user = await requireRole(ctx, 'teacher');
    const row = await ctx.db.get(exceptionId);
    if (!row || row.teacherId !== user._id) throw new ConvexError({ code: 'NOT_FOUND' });
    await ctx.db.delete(exceptionId);
  },
});

/**
 * Start times a student can book with a teacher (public, like the profile page). At most 14 days
 * per call, inside the booking horizon; `timeZone` is the teacher's, for the page to name it.
 */
/** The free start times of one teacher in a window, or null when the profile cannot be booked. */
async function freeStartTimes(
  ctx: QueryCtx,
  args: { teacherId: Id<'users'>; durationMin: number; fromMs: number; toMs: number },
  policy: Awaited<ReturnType<typeof getPolicy>>,
): Promise<{ timeZone: string | null; slots: number[] }> {
  const profile = await ctx.db
    .query('teacherProfiles')
    .withIndex('by_user', (q) => q.eq('userId', args.teacherId))
    .unique();
  if (!profile || !profile.visible) return { timeZone: null, slots: [] };
  if (args.durationMin !== 25 && args.durationMin !== 50) {
    throw new ConvexError({ code: 'INVALID_DURATION' });
  }
  const now = Date.now();
  const horizon = now + policy.booking.bookingHorizonDays * DAY_MS;
  const fromMs = Math.max(args.fromMs, now);
  const toMs = Math.min(args.toMs, horizon, fromMs + MAX_RANGE_DAYS * DAY_MS);
  if (toMs <= fromMs) return { timeZone: profile.timeZone, slots: [] };
  const slots = await teacherFreeSlots(ctx, profile, now, fromMs, toMs, args.durationMin);
  return { timeZone: profile.timeZone, slots: slots.map((slot) => slot.startsAt) };
}

export const freeSlots = query({
  args: {
    teacherId: v.id('users'),
    durationMin: v.number(),
    fromMs: v.number(),
    toMs: v.number(),
  },
  handler: async (ctx, args) => await freeStartTimes(ctx, args, await getPolicy(ctx)),
});

/** How many teachers `nextSlots` answers for in one call: a page of search results. */
const MAX_NEXT_SLOTS_TEACHERS = 30;

/**
 * The next few free times of several teachers in one read, for the chips on the search cards: one
 * subscription for the page instead of one per card. `slots` is keyed by teacher id; a teacher that
 * cannot be booked (or a length they do not offer) just has none.
 */
export const nextSlots = query({
  args: {
    requests: v.array(v.object({ teacherId: v.id('users'), durationMin: v.number() })),
    fromMs: v.number(),
    toMs: v.number(),
    limit: v.number(),
  },
  handler: async (ctx, { requests, fromMs, toMs, limit }) => {
    if (requests.length > MAX_NEXT_SLOTS_TEACHERS) throw new ConvexError({ code: 'TOO_MANY' });
    const policy = await getPolicy(ctx);
    const slots: Record<string, number[]> = {};
    for (const request of requests) {
      const found = await freeStartTimes(ctx, { ...request, fromMs, toMs }, policy);
      slots[`${request.teacherId}:${request.durationMin}`] = found.slots.slice(
        0,
        Math.max(0, Math.min(limit, 10)),
      );
    }
    return { slots };
  },
});
