import { v } from 'convex/values';
import { REMINDER_EMAIL_MINUTES } from '@videdoo/shared';
import { internal } from './_generated/api';
import type { Doc } from './_generated/dataModel';
import { internalAction, internalQuery } from './_generated/server';
import { buildCalendar, lessonIcsEvent } from './lib/calendar';
import {
  canEmail,
  formatWhen,
  interpolate,
  kindSendsEmail,
  messagesFor,
  notificationText,
  renderEmail,
  subjectFor,
  type RenderedEmail,
} from './lib/email';

interface Attachment {
  filename: string;
  /** base64 */
  content: string;
  content_type: string;
}

function appUrl(): string {
  return (process.env.APP_URL ?? 'http://localhost:3000').replace(/\/$/, '');
}

function languageOf(user: Pick<Doc<'users'>, 'uiLanguage'>): 'en' | 'tr' {
  return user.uiLanguage === 'tr' ? 'tr' : 'en';
}

function toBase64(text: string): string {
  return btoa(String.fromCharCode(...new TextEncoder().encode(text)));
}

/**
 * One call to Resend with a timeout and up to three tries (network errors, 429 and 5xx).
 * `idempotencyKey` makes a retry safe: Resend sends the e-mail once.
 */
export async function sendViaResend(
  mail: RenderedEmail & { to: string; attachments?: Attachment[] },
  idempotencyKey: string,
  fetchImpl: typeof fetch = fetch,
): Promise<'sent' | 'skipped' | 'failed'> {
  const key = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!key || !from) return 'skipped';
  for (let attempt = 1; attempt <= 3; attempt++) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10_000);
    try {
      const response = await fetchImpl('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${key}`,
          'Content-Type': 'application/json',
          'Idempotency-Key': idempotencyKey,
        },
        body: JSON.stringify({
          from,
          to: [mail.to],
          subject: mail.subject,
          html: mail.html,
          text: mail.text,
          ...(mail.attachments?.length ? { attachments: mail.attachments } : {}),
        }),
        signal: controller.signal,
      });
      if (response.ok) return 'sent';
      // A refusal that retrying cannot fix (bad address, bad key): stop.
      if (response.status !== 429 && response.status < 500) return 'failed';
    } catch {
      // Timeout or network error: try again.
    } finally {
      clearTimeout(timer);
    }
    if (attempt < 3) await new Promise((resolve) => setTimeout(resolve, 500 * attempt));
  }
  return 'failed';
}

/** What the e-mail for a notification needs, read in one query. */
export const loadForNotification = internalQuery({
  args: { notificationId: v.id('notifications') },
  handler: async (ctx, { notificationId }) => {
    const notification = await ctx.db.get(notificationId);
    if (!notification) return null;
    const user = await ctx.db.get(notification.userId);
    if (!user) return null;
    const lesson = notification.lessonId ? await ctx.db.get(notification.lessonId) : null;
    const otherUser = lesson
      ? await ctx.db.get(lesson.studentId === user._id ? lesson.teacherId : lesson.studentId)
      : null;
    return {
      notification,
      user: {
        _id: user._id,
        email: user.email,
        displayName: user.displayName,
        uiLanguage: user.uiLanguage,
        timeZone: user.timeZone,
        status: user.status,
        emailNotifications: user.emailNotifications,
      },
      lesson,
      otherName: otherUser?.displayName ?? '',
      side: lesson
        ? lesson.studentId === user._id
          ? ('student' as const)
          : ('teacher' as const)
        : null,
    };
  },
});

const ATTACH_REQUEST = new Set(['lesson_booked', 'lesson_accepted', 'lesson_rescheduled']);

export const sendNotification = internalAction({
  args: { notificationId: v.id('notifications') },
  handler: async (ctx, { notificationId }): Promise<'sent' | 'skipped' | 'failed'> => {
    const data = await ctx.runQuery(internal.emails.loadForNotification, { notificationId });
    if (!data) return 'skipped';
    const { notification, user, lesson, otherName, side } = data;
    if (!kindSendsEmail(notification.kind)) return 'skipped';
    if (user.status !== 'active' || user.emailNotifications === false) return 'skipped';
    if (!canEmail(user.email)) return 'skipped';
    // The 10-minute reminder is in-app only.
    if (
      notification.kind === 'lesson_reminder' &&
      !REMINDER_EMAIL_MINUTES.includes(notification.data?.minutesBefore ?? 0)
    ) {
      return 'skipped';
    }

    const language = languageOf(user);
    const messages = messagesFor(language);
    const name = notification.data?.name ?? otherName;
    const when = notification.data?.startsAt
      ? formatWhen(notification.data.startsAt, language, user.timeZone)
      : '';
    const lines = [
      notificationText(language, notification.kind, {
        name,
        time: when,
        days: notification.data?.days ?? 0,
        hours: notification.data?.hours ?? 0,
      }),
    ];
    if (notification.kind === 'lesson_reminder') {
      const key = `reminder${notification.data?.minutesBefore}` as 'reminder1440' | 'reminder60';
      lines.unshift(interpolate(messages.email[key], { name }));
    }

    // A calendar invitation (or cancellation) travels with the booking e-mails (decision G3).
    const attachments: Attachment[] = [];
    if (
      lesson &&
      (ATTACH_REQUEST.has(notification.kind) || notification.kind === 'lesson_cancelled')
    ) {
      const cancelled = notification.kind === 'lesson_cancelled';
      const base = appUrl();
      const path = side === 'teacher' ? '/teach/lessons' : '/app/lessons';
      const event = lessonIcsEvent(lesson, {
        otherName,
        uiLanguage: language,
        url: `${base}${path}`,
      });
      attachments.push({
        filename: 'lesson.ics',
        content: toBase64(
          buildCalendar([event], {
            name: 'videdoo',
            method: cancelled ? 'CANCEL' : 'REQUEST',
            now: Date.now(),
          }),
        ),
        content_type: `text/calendar; method=${cancelled ? 'CANCEL' : 'REQUEST'}; charset=utf-8`,
      });
      lines.push(messages.email.calendarNote);
    }

    const base = appUrl();
    const path =
      side === 'teacher'
        ? notification.kind === 'lesson_requested'
          ? '/teach/requests'
          : '/teach/lessons'
        : side === 'student'
          ? '/app/lessons'
          : '/app';
    const rendered = renderEmail({
      language,
      recipientName: user.displayName,
      subject:
        notification.kind === 'lesson_reminder'
          ? interpolate(messages.email.subjects.lesson_reminder, { name })
          : subjectFor(language, notification.kind, { name }),
      lines,
      buttonUrl: `${base}${path}`,
      settingsUrl: `${base}/app/settings`,
    });
    return await sendViaResend(
      { ...rendered, to: user.email, attachments },
      `notification-${notificationId}`,
    );
  },
});

export const loadRecipient = internalQuery({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    const user = await ctx.db.get(userId);
    if (!user) return null;
    return {
      email: user.email,
      displayName: user.displayName,
      uiLanguage: user.uiLanguage,
      status: user.status,
      emailNotifications: user.emailNotifications,
    };
  },
});

/** One e-mail for a run of unread messages (plan/08 "Notifications"). */
export const sendMessageDigest = internalAction({
  args: {
    recipientId: v.id('users'),
    senderName: v.string(),
    unread: v.number(),
    area: v.union(v.literal('student'), v.literal('teacher')),
    /** Makes a retry of the same digest safe. */
    digestKey: v.optional(v.string()),
  },
  handler: async (ctx, args): Promise<'sent' | 'skipped' | 'failed'> => {
    const user = await ctx.runQuery(internal.emails.loadRecipient, { userId: args.recipientId });
    if (!user || user.status !== 'active' || user.emailNotifications === false) return 'skipped';
    if (!canEmail(user.email)) return 'skipped';
    const language = languageOf(user);
    const m = messagesFor(language).email;
    const one = args.unread === 1;
    const values = { name: args.senderName, count: args.unread };
    const base = appUrl();
    const rendered = renderEmail({
      language,
      recipientName: user.displayName,
      subject: interpolate(one ? m.digestSubjectOne : m.digestSubjectMany, values),
      lines: [interpolate(one ? m.digestBodyOne : m.digestBodyMany, values)],
      buttonUrl: `${base}${args.area === 'teacher' ? '/teach/messages' : '/app/messages'}`,
      settingsUrl: `${base}/app/settings`,
    });
    return await sendViaResend(
      { ...rendered, to: user.email },
      args.digestKey ?? `digest-${args.recipientId}-${args.unread}-${Date.now()}`,
    );
  },
});
