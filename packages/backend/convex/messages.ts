import { ConvexError, v } from 'convex/values';
import {
  DAY_MS,
  MESSAGES_PER_MINUTE,
  MESSAGES_PER_MINUTE_TOTAL,
  NEW_CONVERSATIONS_PER_DAY,
  MESSAGE_DIGEST_DELAY_MS,
  MESSAGE_MAX_CHARS,
  REPORT_NOTE_MAX_CHARS,
  stripContactDetails,
} from '@videdoo/shared';
import { internal } from './_generated/api';
import type { Doc, Id } from './_generated/dataModel';
import { internalMutation, mutation, query } from './_generated/server';
import type { MutationCtx, QueryCtx } from './_generated/server';
import { requireUser } from './lib/auth';
import { notify } from './lib/notify';

function messageError(code: string, detail?: string) {
  return new ConvexError({ code, ...(detail === undefined ? {} : { detail }) });
}

/** Our own links stay in messages; everything else that looks like contact details goes. */
function ownHosts(): string[] {
  const url = process.env.APP_URL;
  if (!url) return [];
  try {
    return [new URL(url).hostname];
  } catch {
    return [];
  }
}

async function blockBetween(ctx: QueryCtx, a: Id<'users'>, b: Id<'users'>) {
  const [aBlocksB, bBlocksA] = await Promise.all([
    ctx.db
      .query('blocks')
      .withIndex('by_blocker_blocked', (q) => q.eq('blockerId', a).eq('blockedId', b))
      .first(),
    ctx.db
      .query('blocks')
      .withIndex('by_blocker_blocked', (q) => q.eq('blockerId', b).eq('blockedId', a))
      .first(),
  ]);
  return { blockedByMe: aBlocksB !== null, blockedMe: bBlocksA !== null };
}

async function conversationFor(
  ctx: QueryCtx,
  conversationId: Id<'conversations'>,
  me: Doc<'users'>,
) {
  const conversation = await ctx.db.get(conversationId);
  if (!conversation || (conversation.studentId !== me._id && conversation.teacherId !== me._id)) {
    throw messageError('NOT_FOUND');
  }
  return conversation;
}

/** The teacher profile page to link to, when the other side of the conversation is the teacher. */
async function otherProfileId(ctx: QueryCtx, conversation: Doc<'conversations'>, me: Id<'users'>) {
  if (conversation.teacherId === me) return null;
  const profile = await ctx.db
    .query('teacherProfiles')
    .withIndex('by_user', (q) => q.eq('userId', conversation.teacherId))
    .unique();
  return profile?._id ?? null;
}

function otherSide(conversation: Doc<'conversations'>, me: Id<'users'>): Id<'users'> {
  return conversation.studentId === me ? conversation.teacherId : conversation.studentId;
}

/** Called when a pair's first paid lesson is released (M7): from then on contact details may be shared. */
export async function markFirstPaidLesson(
  ctx: MutationCtx,
  studentId: Id<'users'>,
  teacherId: Id<'users'>,
) {
  const conversation = await ctx.db
    .query('conversations')
    .withIndex('by_pair', (q) => q.eq('studentId', studentId).eq('teacherId', teacherId))
    .unique();
  if (conversation && conversation.firstPaidLessonAt === undefined) {
    await ctx.db.patch(conversation._id, { firstPaidLessonAt: Date.now() });
  }
}

/**
 * Opens (or finds) the conversation with another person. A student starts one with a teacher
 * who is visible in search; either side may start one when they share a lesson.
 */
export const start = mutation({
  args: { otherUserId: v.id('users') },
  handler: async (ctx, { otherUserId }) => {
    const me = await requireUser(ctx);
    if (otherUserId === me._id) throw messageError('FORBIDDEN');
    const other = await ctx.db.get(otherUserId);
    if (!other || other.status !== 'active') throw messageError('NOT_FOUND');

    const [asStudent, asTeacher] = await Promise.all([
      ctx.db
        .query('lessons')
        .withIndex('by_student_startsAt', (q) => q.eq('studentId', me._id))
        .filter((q) => q.eq(q.field('teacherId'), otherUserId))
        .first(),
      ctx.db
        .query('lessons')
        .withIndex('by_teacher_startsAt', (q) => q.eq('teacherId', me._id))
        .filter((q) => q.eq(q.field('studentId'), otherUserId))
        .first(),
    ]);
    const otherProfile = await ctx.db
      .query('teacherProfiles')
      .withIndex('by_user', (q) => q.eq('userId', otherUserId))
      .unique();

    let studentId: Id<'users'>;
    let teacherId: Id<'users'>;
    if (asStudent || (otherProfile?.visible && me.roles.includes('student'))) {
      studentId = me._id;
      teacherId = otherUserId;
    } else if (asTeacher) {
      studentId = otherUserId;
      teacherId = me._id;
    } else {
      throw messageError('FORBIDDEN');
    }
    if (!(await ctx.db.get(teacherId))?.roles.includes('teacher')) throw messageError('FORBIDDEN');

    const existing = await ctx.db
      .query('conversations')
      .withIndex('by_pair', (q) => q.eq('studentId', studentId).eq('teacherId', teacherId))
      .unique();
    if (existing) return existing._id;
    const now = Date.now();
    // One account must not open a conversation with every teacher: new conversations with people
    // the person shares no lesson with are limited per day.
    if (!asStudent && !asTeacher) {
      const today = await ctx.db
        .query('conversations')
        .withIndex('by_student_createdAt', (q) =>
          q.eq('studentId', me._id).gte('createdAt', now - DAY_MS),
        )
        .take(NEW_CONVERSATIONS_PER_DAY);
      if (today.length >= NEW_CONVERSATIONS_PER_DAY) throw messageError('TOO_MANY_CONVERSATIONS');
    }
    return await ctx.db.insert('conversations', {
      studentId,
      teacherId,
      lastMessageAt: now,
      createdAt: now,
    });
  },
});

async function unreadIn(ctx: QueryCtx, conversationId: Id<'conversations'>, me: Id<'users'>) {
  const recent = await ctx.db
    .query('messages')
    .withIndex('by_conversation_createdAt', (q) => q.eq('conversationId', conversationId))
    .order('desc')
    .take(50);
  return recent.filter((m) => m.senderId !== me && m.readAt === undefined).length;
}

export const listConversations = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const [asStudent, asTeacher] = await Promise.all([
      ctx.db
        .query('conversations')
        .withIndex('by_student', (q) => q.eq('studentId', me._id))
        .order('desc')
        .take(50),
      ctx.db
        .query('conversations')
        .withIndex('by_teacher', (q) => q.eq('teacherId', me._id))
        .order('desc')
        .take(50),
    ]);
    const all = [...asStudent, ...asTeacher].sort((a, b) => b.lastMessageAt - a.lastMessageAt);
    return await Promise.all(
      all.map(async (conversation) => {
        const otherId = otherSide(conversation, me._id);
        const [other, last, unread, blocks, profileId] = await Promise.all([
          ctx.db.get(otherId),
          ctx.db
            .query('messages')
            .withIndex('by_conversation_createdAt', (q) => q.eq('conversationId', conversation._id))
            .order('desc')
            .first(),
          unreadIn(ctx, conversation._id, me._id),
          blockBetween(ctx, me._id, otherId),
          otherProfileId(ctx, conversation, me._id),
        ]);
        return {
          _id: conversation._id,
          otherUserId: otherId,
          /** The other side's public teacher profile (only when they are the teacher). */
          otherProfileId: profileId,
          otherName: other?.displayName ?? '',
          /** My side in this conversation, for the page to link to the right area. */
          myRole: conversation.studentId === me._id ? ('student' as const) : ('teacher' as const),
          lastMessageAt: conversation.lastMessageAt,
          lastMessage: last
            ? { body: last.body.slice(0, 140), mine: last.senderId === me._id }
            : null,
          unread,
          contactAllowed: conversation.firstPaidLessonAt !== undefined,
          ...blocks,
        };
      }),
    );
  },
});

/** Unread messages across all conversations, for the badge on the Messages button. */
export const unreadCount = query({
  args: {},
  handler: async (ctx) => {
    const me = await requireUser(ctx);
    const [asStudent, asTeacher] = await Promise.all([
      ctx.db
        .query('conversations')
        .withIndex('by_student', (q) => q.eq('studentId', me._id))
        .order('desc')
        .take(50),
      ctx.db
        .query('conversations')
        .withIndex('by_teacher', (q) => q.eq('teacherId', me._id))
        .order('desc')
        .take(50),
    ]);
    const counts = await Promise.all(
      [...asStudent, ...asTeacher].map((c) => unreadIn(ctx, c._id, me._id)),
    );
    return counts.reduce((sum, n) => sum + n, 0);
  },
});

export const thread = query({
  args: { conversationId: v.id('conversations') },
  handler: async (ctx, { conversationId }) => {
    const me = await requireUser(ctx);
    const conversation = await conversationFor(ctx, conversationId, me);
    const otherId = otherSide(conversation, me._id);
    const [other, recent, blocks, profileId] = await Promise.all([
      ctx.db.get(otherId),
      ctx.db
        .query('messages')
        .withIndex('by_conversation_createdAt', (q) => q.eq('conversationId', conversationId))
        .order('desc')
        .take(100),
      blockBetween(ctx, me._id, otherId),
      otherProfileId(ctx, conversation, me._id),
    ]);
    return {
      otherUserId: otherId,
      otherProfileId: profileId,
      otherName: other?.displayName ?? '',
      contactAllowed: conversation.firstPaidLessonAt !== undefined,
      ...blocks,
      messages: recent.reverse().map((m) => ({
        _id: m._id,
        mine: m.senderId === me._id,
        body: m.body,
        blockedContent: m.blockedContent,
        createdAt: m.createdAt,
        read: m.readAt !== undefined,
      })),
    };
  },
});

export const send = mutation({
  args: { conversationId: v.id('conversations'), body: v.string() },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const conversation = await conversationFor(ctx, args.conversationId, me);
    const otherId = otherSide(conversation, me._id);
    const other = await ctx.db.get(otherId);
    if (!other || other.status !== 'active') throw messageError('FORBIDDEN');
    const blocks = await blockBetween(ctx, me._id, otherId);
    if (blocks.blockedByMe || blocks.blockedMe) throw messageError('BLOCKED');

    const raw = args.body.trim();
    if (raw.length === 0 || raw.length > MESSAGE_MAX_CHARS) throw messageError('INVALID_MESSAGE');

    const now = Date.now();
    // A flood is refused: the sender's recent messages across the minute.
    const recentOwn = await ctx.db
      .query('messages')
      .withIndex('by_conversation_createdAt', (q) =>
        q.eq('conversationId', args.conversationId).gte('createdAt', now - 60_000),
      )
      .filter((q) => q.eq(q.field('senderId'), me._id))
      .take(MESSAGES_PER_MINUTE);
    if (recentOwn.length >= MESSAGES_PER_MINUTE) throw messageError('RATE_LIMIT');
    // And across all of the sender's conversations.
    const recentAll = await ctx.db
      .query('messages')
      .withIndex('by_sender_createdAt', (q) =>
        q.eq('senderId', me._id).gte('createdAt', now - 60_000),
      )
      .take(MESSAGES_PER_MINUTE_TOTAL);
    if (recentAll.length >= MESSAGES_PER_MINUTE_TOTAL) throw messageError('RATE_LIMIT');

    // Until the pair's first paid lesson, contact details are removed (decision L1).
    let body = raw;
    let blockedContent = false;
    if (conversation.firstPaidLessonAt === undefined) {
      const filtered = stripContactDetails(raw, { allowedHosts: ownHosts() });
      body = filtered.text;
      blockedContent = filtered.blocked;
      if (body.length === 0) throw messageError('CONTACT_ONLY');
    }

    // The first of a run of unread messages starts the in-app notice and the 10-minute e-mail digest.
    const newestOwn = await ctx.db
      .query('messages')
      .withIndex('by_conversation_createdAt', (q) => q.eq('conversationId', args.conversationId))
      .order('desc')
      .take(20);
    const alreadyUnread = newestOwn.some((m) => m.senderId === me._id && m.readAt === undefined);

    const messageId = await ctx.db.insert('messages', {
      conversationId: args.conversationId,
      senderId: me._id,
      body,
      blockedContent,
      createdAt: now,
    });
    await ctx.db.patch(args.conversationId, { lastMessageAt: now });
    if (!alreadyUnread) {
      await notify(
        ctx,
        otherId,
        'new_message',
        { conversationId: args.conversationId },
        { name: me.displayName },
      );
      await ctx.scheduler.runAfter(MESSAGE_DIGEST_DELAY_MS, internal.messages.digest, {
        messageId,
      });
    }
    return { messageId, blockedContent };
  },
});

export const markRead = mutation({
  args: { conversationId: v.id('conversations') },
  handler: async (ctx, { conversationId }) => {
    const me = await requireUser(ctx);
    await conversationFor(ctx, conversationId, me);
    const recent = await ctx.db
      .query('messages')
      .withIndex('by_conversation_createdAt', (q) => q.eq('conversationId', conversationId))
      .order('desc')
      .take(100);
    const now = Date.now();
    for (const m of recent) {
      if (m.senderId !== me._id && m.readAt === undefined)
        await ctx.db.patch(m._id, { readAt: now });
    }
  },
});

/** The e-mail digest for an unread message (plan/08 "Notifications"): only if it is still unread. */
export const digest = internalMutation({
  args: { messageId: v.id('messages') },
  handler: async (ctx, { messageId }) => {
    const message = await ctx.db.get(messageId);
    if (!message || message.readAt !== undefined) return;
    const conversation = await ctx.db.get(message.conversationId);
    if (!conversation) return;
    const recipientId = otherSide(conversation, message.senderId);
    const [sender, unread] = await Promise.all([
      ctx.db.get(message.senderId),
      unreadIn(ctx, message.conversationId, recipientId),
    ]);
    if (unread === 0) return;
    await ctx.scheduler.runAfter(0, internal.emails.sendMessageDigest, {
      recipientId,
      senderName: sender?.displayName ?? '',
      unread,
      area: conversation.studentId === recipientId ? 'student' : 'teacher',
    });
  },
});

export const block = mutation({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    const me = await requireUser(ctx);
    if (userId === me._id) throw messageError('FORBIDDEN');
    const existing = await ctx.db
      .query('blocks')
      .withIndex('by_blocker_blocked', (q) => q.eq('blockerId', me._id).eq('blockedId', userId))
      .first();
    if (!existing) {
      await ctx.db.insert('blocks', {
        blockerId: me._id,
        blockedId: userId,
        createdAt: Date.now(),
      });
    }
  },
});

export const unblock = mutation({
  args: { userId: v.id('users') },
  handler: async (ctx, { userId }) => {
    const me = await requireUser(ctx);
    const existing = await ctx.db
      .query('blocks')
      .withIndex('by_blocker_blocked', (q) => q.eq('blockerId', me._id).eq('blockedId', userId))
      .first();
    if (existing) await ctx.db.delete(existing._id);
  },
});

/** Reports one message from the other person in a conversation. */
export const reportMessage = mutation({
  args: { messageId: v.id('messages'), note: v.string() },
  handler: async (ctx, args) => {
    const me = await requireUser(ctx);
    const message = await ctx.db.get(args.messageId);
    if (!message) throw messageError('NOT_FOUND');
    await conversationFor(ctx, message.conversationId, me);
    if (message.senderId === me._id) throw messageError('FORBIDDEN');
    const note = args.note.trim();
    if (note.length > REPORT_NOTE_MAX_CHARS) throw messageError('INVALID_MESSAGE');
    const duplicate = await ctx.db
      .query('reports')
      .withIndex('by_status', (q) => q.eq('status', 'open'))
      .filter((q) =>
        q.and(q.eq(q.field('reporterId'), me._id), q.eq(q.field('contextId'), args.messageId)),
      )
      .first();
    if (duplicate) return duplicate._id;
    return await ctx.db.insert('reports', {
      reporterId: me._id,
      targetUserId: message.senderId,
      context: 'message',
      contextId: args.messageId,
      note,
      status: 'open',
      createdAt: Date.now(),
    });
  },
});
