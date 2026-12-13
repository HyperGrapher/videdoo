import { v } from 'convex/values';
import { CHAT_MAX_CHARS, MINUTE_MS, stripContactDetails } from '@videdoo/shared';
import { mutation, query } from './_generated/server';
import { requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';
import { lessonError } from './lib/lessonOps';

const CHAT_PER_MINUTE = 30;

/** Our own links stay in chat; everything else that looks like contact details goes. */
function ownHosts(): string[] {
  const url = process.env.APP_URL;
  if (!url) return [];
  try {
    return [new URL(url).hostname];
  } catch {
    return [];
  }
}

/**
 * Saves one chat message of the lesson (decision L3). The sender then also sends the saved text over
 * the data channel, so what the other side sees is already filtered. A retry with the same
 * `clientId` returns the message that was saved the first time.
 */
export const send = mutation({
  args: { lessonId: v.id('lessons'), clientId: v.string(), text: v.string() },
  handler: async (ctx, { lessonId, clientId, text }) => {
    const user = await requireUser(ctx);
    const { lesson } = await loadParticipant(ctx, lessonId, user);

    const earlier = await ctx.db
      .query('lessonChat')
      .withIndex('by_lesson_client', (q) => q.eq('lessonId', lessonId).eq('clientId', clientId))
      .unique();
    if (earlier) {
      return {
        id: earlier._id,
        text: earlier.text,
        at: earlier.at,
        blocked: earlier.blockedContent,
      };
    }

    if (lesson.status !== 'confirmed' && lesson.status !== 'live') throw lessonError('ROOM_CLOSED');
    const now = Date.now();
    const { window } = await windowOf(ctx, lesson);
    if (now < window.opensAt || now > window.signalsUntil) throw lessonError('ROOM_CLOSED');

    const raw = text.trim();
    if (clientId.length === 0 || clientId.length > 64) throw lessonError('INVALID_MESSAGE');
    if (raw.length === 0 || raw.length > CHAT_MAX_CHARS) throw lessonError('INVALID_MESSAGE');

    const recent = await ctx.db
      .query('lessonChat')
      .withIndex('by_lesson_at', (q) => q.eq('lessonId', lessonId).gte('at', now - MINUTE_MS))
      .filter((q) => q.eq(q.field('authorId'), user._id))
      .take(CHAT_PER_MINUTE);
    if (recent.length >= CHAT_PER_MINUTE) throw lessonError('RATE_LIMIT');

    // Until the pair's first paid lesson, contact details are removed (decision L1), as in messages.
    const conversation = await ctx.db
      .query('conversations')
      .withIndex('by_pair', (q) =>
        q.eq('studentId', lesson.studentId).eq('teacherId', lesson.teacherId),
      )
      .unique();
    let body = raw;
    let blocked = false;
    if (conversation?.firstPaidLessonAt === undefined) {
      const filtered = stripContactDetails(raw, { allowedHosts: ownHosts() });
      body = filtered.text;
      blocked = filtered.blocked;
      if (body.length === 0) throw lessonError('CONTACT_ONLY');
    }

    const id = await ctx.db.insert('lessonChat', {
      lessonId,
      authorId: user._id,
      clientId,
      text: body,
      blockedContent: blocked,
      at: now,
    });
    return { id, text: body, at: now, blocked };
  },
});

/** The saved chat of a lesson, oldest first. Either person can read it, also after the lesson. */
export const list = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson } = await loadParticipant(ctx, lessonId, user);
    const rows = await ctx.db
      .query('lessonChat')
      .withIndex('by_lesson_at', (q) => q.eq('lessonId', lessonId))
      .take(500);
    return rows.map((row) => ({
      id: row._id,
      clientId: row.clientId,
      author: row.authorId === lesson.teacherId ? ('teacher' as const) : ('student' as const),
      mine: row.authorId === user._id,
      text: row.text,
      at: row.at,
    }));
  },
});
