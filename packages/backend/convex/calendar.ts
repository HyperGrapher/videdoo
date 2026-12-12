import { v } from 'convex/values';
import { DAY_MS, buildCalendar } from '@videdoo/shared';
import { internalQuery, mutation, query } from './_generated/server';
import { requireUser } from './lib/auth';
import { icsStatusFor, lessonIcsEvent } from './lib/calendar';
import { newFeedToken } from './users';

/** From 30 days back to 6 months ahead; gone lessons stay as STATUS:CANCELLED for 7 days (plan/08). */
const PAST_DAYS = 30;
const FUTURE_DAYS = 183;
const CANCELLED_KEEP_DAYS = 7;

function feedUrl(token: string): string {
  const base = (process.env.CONVEX_SITE_URL ?? '').replace(/\/$/, '');
  return `${base}/calendar/${token}.ics`;
}

/** The signed-in user's private feed address (decision G3). */
export const feedInfo = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    return { url: feedUrl(user.calendarFeedToken) };
  },
});

/** A new token: the old link stops working at once. */
export const resetFeedToken = mutation({
  args: {},
  handler: async (ctx) => {
    const user = await requireUser(ctx);
    const token = newFeedToken();
    await ctx.db.patch(user._id, { calendarFeedToken: token });
    return { url: feedUrl(token) };
  },
});

/** The `.ics` text for a token, or null when no account has it. Served by the HTTP action in http.ts. */
export const feedForToken = internalQuery({
  args: { token: v.string() },
  handler: async (ctx, { token }) => {
    const user = await ctx.db
      .query('users')
      .withIndex('by_calendarFeedToken', (q) => q.eq('calendarFeedToken', token))
      .unique();
    if (!user || user.status !== 'active') return null;
    const now = Date.now();
    const from = now - PAST_DAYS * DAY_MS;
    const to = now + FUTURE_DAYS * DAY_MS;
    const [asStudent, asTeacher] = await Promise.all([
      ctx.db
        .query('lessons')
        .withIndex('by_student_startsAt', (q) =>
          q.eq('studentId', user._id).gte('startsAt', from).lte('startsAt', to),
        )
        .take(500),
      ctx.db
        .query('lessons')
        .withIndex('by_teacher_startsAt', (q) =>
          q.eq('teacherId', user._id).gte('startsAt', from).lte('startsAt', to),
        )
        .take(500),
    ]);
    const base = (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
    const names = new Map<string, string>();
    const nameOf = async (id: (typeof asStudent)[number]['studentId']) => {
      if (!names.has(id)) names.set(id, (await ctx.db.get(id))?.displayName ?? '');
      return names.get(id)!;
    };
    const events = [];
    for (const lesson of [...asStudent, ...asTeacher]) {
      if (
        icsStatusFor(lesson.status) === 'CANCELLED' &&
        (lesson.cancelledAt ?? 0) < now - CANCELLED_KEEP_DAYS * DAY_MS
      ) {
        continue;
      }
      const iAmStudent = lesson.studentId === user._id;
      events.push(
        lessonIcsEvent(lesson, {
          otherName: await nameOf(iAmStudent ? lesson.teacherId : lesson.studentId),
          uiLanguage: user.uiLanguage,
          url: `${base}${iAmStudent ? '/app/lessons' : '/teach/lessons'}`,
        }),
      );
    }
    events.sort((a, b) => a.startsAt - b.startsAt || a.uid.localeCompare(b.uid));
    return buildCalendar(events, { name: 'videdoo', now });
  },
});
