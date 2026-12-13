import { ConvexError, v } from 'convex/values';
import {
  DECK_TITLE_MAX,
  MAX_DECKS_PER_TEACHER,
  MAX_DECK_PAGES,
  SLIDE_UPLOADS_PER_DAY,
  checkSlideUpload,
  deckKindFor,
  fileExtension,
} from '@videdoo/shared';
import { internal } from './_generated/api';
import { internalAction, mutation, query } from './_generated/server';
import { requireRole, requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';
import { lessonError } from './lib/lessonOps';
import { presign, privateReadUrl, r2Config, uploadUrl } from './lib/r2';

function slideError(code: string, extra: Record<string, unknown> = {}): never {
  throw new ConvexError({ code, ...extra });
}

/** The library of the signed-in teacher, newest first. */
export const mine = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const decks = await ctx.db
      .query('slideDecks')
      .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', user._id))
      .order('desc')
      .take(MAX_DECKS_PER_TEACHER);
    return decks.map((deck) => ({
      id: deck._id,
      title: deck.title,
      kind: deck.kind,
      pageCount: deck.pageCount,
      size: deck.size,
      createdAt: deck.createdAt,
    }));
  },
});

/** A signed URL to upload one PDF or image to the library. R2 enforces the type and exact size. */
export const createUploadUrl = mutation({
  args: { contentType: v.string(), size: v.number() },
  handler: async (ctx, { contentType, size }) => {
    const user = await requireRole(ctx, 'teacher');
    const verdict = checkSlideUpload(contentType, size);
    if (verdict !== 'ok') slideError('INVALID_UPLOAD', { reason: verdict });
    const config = r2Config();
    if (!config) slideError('R2_NOT_CONFIGURED');

    const since = Date.now() - 24 * 60 * 60 * 1000;
    const recent = await ctx.db
      .query('uploads')
      .withIndex('by_user_createdAt', (q) => q.eq('userId', user._id).gt('createdAt', since))
      .take(SLIDE_UPLOADS_PER_DAY);
    if (recent.length >= SLIDE_UPLOADS_PER_DAY) slideError('UPLOAD_LIMIT');

    const key = `slides/${user._id}/${crypto.randomUUID()}.${fileExtension(contentType)}`;
    const upload = await uploadUrl(config!, key, contentType, size);
    await ctx.db.insert('uploads', {
      userId: user._id,
      key,
      purpose: 'slideDeck',
      createdAt: Date.now(),
    });
    return { key, ...upload };
  },
});

/** Adds an uploaded file to the library. The page count comes from the browser's pdf.js. */
export const register = mutation({
  args: {
    key: v.string(),
    contentType: v.string(),
    size: v.number(),
    title: v.string(),
    pageCount: v.number(),
  },
  handler: async (ctx, { key, contentType, size, title, pageCount }) => {
    const user = await requireRole(ctx, 'teacher');
    const kind = deckKindFor(contentType);
    const name = title.trim();
    if (!kind || checkSlideUpload(contentType, size) !== 'ok') slideError('INVALID_UPLOAD');
    if (name.length === 0 || name.length > DECK_TITLE_MAX) slideError('INVALID_TITLE');
    if (!Number.isInteger(pageCount) || pageCount < 1 || pageCount > MAX_DECK_PAGES) {
      slideError('INVALID_PAGE_COUNT');
    }
    if (kind === 'image' && pageCount !== 1) slideError('INVALID_PAGE_COUNT');

    const upload = await ctx.db
      .query('uploads')
      .withIndex('by_key', (q) => q.eq('key', key))
      .unique();
    if (
      !upload ||
      upload.userId !== user._id ||
      upload.purpose !== 'slideDeck' ||
      upload.attachedAt !== undefined
    ) {
      slideError('UNKNOWN_UPLOAD');
    }
    const existing = await ctx.db
      .query('slideDecks')
      .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', user._id))
      .take(MAX_DECKS_PER_TEACHER);
    if (existing.length >= MAX_DECKS_PER_TEACHER) slideError('LIBRARY_FULL');

    const now = Date.now();
    await ctx.db.patch(upload!._id, { attachedAt: now });
    return await ctx.db.insert('slideDecks', {
      teacherId: user._id,
      title: name,
      kind: kind!,
      key,
      contentType,
      size,
      pageCount,
      createdAt: now,
    });
  },
});

export const rename = mutation({
  args: { deckId: v.id('slideDecks'), title: v.string() },
  handler: async (ctx, { deckId, title }) => {
    const user = await requireRole(ctx, 'teacher');
    const deck = await ctx.db.get(deckId);
    if (!deck || deck.teacherId !== user._id) slideError('NOT_FOUND');
    const name = title.trim();
    if (name.length === 0 || name.length > DECK_TITLE_MAX) slideError('INVALID_TITLE');
    await ctx.db.patch(deckId, { title: name });
  },
});

/** Removes the deck from the library and deletes its file from R2. */
export const remove = mutation({
  args: { deckId: v.id('slideDecks') },
  handler: async (ctx, { deckId }) => {
    const user = await requireRole(ctx, 'teacher');
    const deck = await ctx.db.get(deckId);
    if (!deck || deck.teacherId !== user._id) slideError('NOT_FOUND');
    await ctx.db.delete(deckId);
    await ctx.scheduler.runAfter(0, internal.slides.deleteObject, { key: deck!.key });
  },
});

export const deleteObject = internalAction({
  args: { key: v.string() },
  handler: async (_ctx, { key }) => {
    const config = r2Config();
    if (!config) return;
    try {
      const url = await presign(config, key, { method: 'DELETE', expiresSeconds: 60 });
      await fetch(url, { method: 'DELETE' });
    } catch {
      // The daily orphan cleanup does not cover attached files; a failed delete leaves one object.
    }
  },
});

/**
 * What the room needs to show a deck: a short-lived read URL for the file. Both people in the
 * lesson can ask while the room can be open, and only for a deck of the lesson's teacher.
 */
export const forLesson = query({
  args: { lessonId: v.id('lessons'), deckId: v.id('slideDecks') },
  handler: async (ctx, { lessonId, deckId }) => {
    const user = await requireUser(ctx);
    const { lesson } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'confirmed' && lesson.status !== 'live') throw lessonError('ROOM_CLOSED');
    const { window } = await windowOf(ctx, lesson);
    const now = Date.now();
    if (now < window.opensAt || now > window.signalsUntil) throw lessonError('ROOM_CLOSED');
    const deck = await ctx.db.get(deckId);
    if (!deck || deck.teacherId !== lesson.teacherId) return null;
    const url = await privateReadUrl(r2Config(), deck.key);
    if (!url) return null;
    return { url, kind: deck.kind, title: deck.title, pageCount: deck.pageCount };
  },
});
