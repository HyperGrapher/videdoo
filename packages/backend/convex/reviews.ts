import { v } from 'convex/values';
import { stripContactDetails } from '@videdoo/shared';
import type { Doc, Id } from './_generated/dataModel';
import { mutation, query, type QueryCtx } from './_generated/server';
import { requireRole } from './lib/auth';
import { completeLesson } from './lib/completion';
import { lessonError } from './lib/lessonOps';
import { getPolicy } from './lib/policy';
import { assertStars, saveRating } from './lib/ratings';

const LIST_LIMIT = 50;
/**
 * How many of a teacher's newest ratings the star bars and the average on these two queries read.
 * Past this the bars describe the latest ratings, which keeps a live query cheap for any teacher.
 */
const RATING_READ_CAP = 1000;

/**
 * The student's private 1 to 5 rating of a lesson (plan/03 "Reviews and ratings"). Rating a
 * lesson that awaits confirmation also confirms it; afterwards the rating can still be changed.
 */
export const rateLesson = mutation({
  args: { lessonId: v.id('lessons'), stars: v.number() },
  handler: async (ctx, { lessonId, stars }) => {
    const user = await requireRole(ctx, 'student');
    const lesson = await ctx.db.get(lessonId);
    if (!lesson) throw lessonError('NOT_FOUND');
    if (lesson.studentId !== user._id) throw lessonError('FORBIDDEN');
    assertStars(stars);
    if (lesson.status === 'awaiting_confirmation') {
      await saveRating(ctx, lesson, stars);
      await completeLesson(ctx, lesson, 'student');
      return;
    }
    if (lesson.status !== 'completed' && lesson.status !== 'resolved') {
      throw lessonError('WRONG_STATUS');
    }
    await saveRating(ctx, lesson, stars);
  },
});

/** The student's own rating of a lesson, for the stars on the lesson card. */
export const myRating = query({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireRole(ctx, 'student');
    const row = await ctx.db
      .query('lessonRatings')
      .withIndex('by_lesson', (q) => q.eq('lessonId', lessonId))
      .unique();
    return row && row.studentId === user._id ? row.stars : null;
  },
});

/** Lessons with this teacher that were completed (including those an issue settled with a payout). */
async function completedLessons(ctx: QueryCtx, studentId: Id<'users'>, teacherId: Id<'users'>) {
  const lessons = await ctx.db
    .query('lessons')
    .withIndex('by_student_teacher', (q) => q.eq('studentId', studentId).eq('teacherId', teacherId))
    .collect();
  return lessons.filter((lesson) => lesson.status === 'completed' || lesson.status === 'resolved')
    .length;
}

async function reviewOf(ctx: QueryCtx, studentId: Id<'users'>, teacherId: Id<'users'>) {
  return await ctx.db
    .query('reviews')
    .withIndex('by_pair', (q) => q.eq('studentId', studentId).eq('teacherId', teacherId))
    .unique();
}

/** Whether the signed-in student can write a public review of a teacher, and the one they wrote. */
export const myReview = query({
  args: { teacherId: v.id('users') },
  handler: async (ctx, { teacherId }) => {
    const user = await requireRole(ctx, 'student');
    const policy = (await getPolicy(ctx)).completion;
    const completed = await completedLessons(ctx, user._id, teacherId);
    const review = await reviewOf(ctx, user._id, teacherId);
    return {
      completed,
      needed: policy.reviewMinLessons,
      canWrite: completed >= policy.reviewMinLessons,
      maxChars: policy.reviewMaxChars,
      review: review
        ? {
            stars: review.stars,
            body: review.body,
            status: review.status,
            updatedAt: review.updatedAt,
          }
        : null,
    };
  },
});

/**
 * Writes or edits the student's public review of a teacher: one per pair, after enough completed
 * lessons. Contact details and links are removed from the text (the moderation of plan/03); an
 * admin can hide a review. The teacher cannot reply in v1.
 */
export const writeReview = mutation({
  args: { teacherId: v.id('users'), stars: v.number(), body: v.string() },
  handler: async (ctx, { teacherId, stars, body }) => {
    const user = await requireRole(ctx, 'student');
    assertStars(stars);
    const policy = (await getPolicy(ctx)).completion;
    if ((await completedLessons(ctx, user._id, teacherId)) < policy.reviewMinLessons) {
      throw lessonError('REVIEW_NOT_YET');
    }
    const filtered = stripContactDetails(body.trim().slice(0, policy.reviewMaxChars));
    if (filtered.text.length === 0) throw lessonError('REVIEW_EMPTY');
    const now = Date.now();
    const existing = await reviewOf(ctx, user._id, teacherId);
    if (existing) {
      // A hidden review stays hidden when it is edited: only an admin brings it back.
      await ctx.db.patch(existing._id, {
        stars,
        body: filtered.text,
        blockedContent: filtered.blocked,
        updatedAt: now,
      });
      return { id: existing._id, blocked: filtered.blocked };
    }
    const id = await ctx.db.insert('reviews', {
      teacherId,
      studentId: user._id,
      stars,
      body: filtered.text,
      blockedContent: filtered.blocked,
      status: 'visible',
      createdAt: now,
      updatedAt: now,
    });
    return { id, blocked: filtered.blocked };
  },
});

async function toPublic(ctx: QueryCtx, review: Doc<'reviews'>) {
  const student = await ctx.db.get(review.studentId);
  return {
    id: review._id,
    stars: review.stars,
    body: review.body,
    studentName: student?.displayName ?? '',
    createdAt: review.createdAt,
    updatedAt: review.updatedAt,
  };
}

/** A teacher's visible public reviews, newest first (anyone, no sign-in needed). */
export const listForTeacher = query({
  args: { teacherId: v.id('users') },
  handler: async (ctx, { teacherId }) => {
    const rows = await ctx.db
      .query('reviews')
      .withIndex('by_teacher_status', (q) => q.eq('teacherId', teacherId).eq('status', 'visible'))
      .order('desc')
      .take(LIST_LIMIT);
    return await Promise.all(rows.map((row) => toPublic(ctx, row)));
  },
});

/**
 * How many 1 to 5 star ratings a teacher has, index 0 for one star (anyone, no sign-in needed).
 * Counts only; the ratings behind them stay private to the students who gave them.
 */
export const distribution = query({
  args: { teacherId: v.id('users') },
  handler: async (ctx, { teacherId }) => {
    const ratings = await ctx.db
      .query('lessonRatings')
      .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', teacherId))
      .order('desc')
      .take(RATING_READ_CAP);
    const counts = [0, 0, 0, 0, 0];
    for (const rating of ratings) {
      const index = rating.stars - 1;
      if (index >= 0 && index < 5) counts[index] = (counts[index] ?? 0) + 1;
    }
    return { counts, total: ratings.length };
  },
});

/** The teacher's ratings summary and public reviews, for `/teach/reviews`. */
export const teacherSummary = query({
  args: {},
  handler: async (ctx) => {
    const user = await requireRole(ctx, 'teacher');
    const ratings = await ctx.db
      .query('lessonRatings')
      .withIndex('by_teacher_createdAt', (q) => q.eq('teacherId', user._id))
      .order('desc')
      .take(RATING_READ_CAP);
    const distribution = [0, 0, 0, 0, 0];
    let total = 0;
    for (const rating of ratings) {
      distribution[rating.stars - 1] = (distribution[rating.stars - 1] ?? 0) + 1;
      total += rating.stars;
    }
    const rows = await ctx.db
      .query('reviews')
      .withIndex('by_teacher_status', (q) => q.eq('teacherId', user._id).eq('status', 'visible'))
      .order('desc')
      .take(LIST_LIMIT);
    return {
      ratingCount: ratings.length,
      ratingAvg: ratings.length === 0 ? null : total / ratings.length,
      distribution,
      reviews: await Promise.all(rows.map((row) => toPublic(ctx, row))),
    };
  },
});

// --- Moderation (admin) ---

/** Every review, newest first, for the admin to read and hide. */
export const adminList = query({
  args: {},
  handler: async (ctx) => {
    await requireRole(ctx, 'admin');
    const rows = await ctx.db.query('reviews').withIndex('by_createdAt').order('desc').take(100);
    return await Promise.all(
      rows.map(async (row) => {
        const teacher = await ctx.db.get(row.teacherId);
        return {
          ...(await toPublic(ctx, row)),
          status: row.status,
          teacherName: teacher?.displayName ?? '',
        };
      }),
    );
  },
});

export const setHidden = mutation({
  args: { reviewId: v.id('reviews'), hidden: v.boolean() },
  handler: async (ctx, { reviewId, hidden }) => {
    const admin = await requireRole(ctx, 'admin');
    const review = await ctx.db.get(reviewId);
    if (!review) throw lessonError('NOT_FOUND');
    await ctx.db.patch(reviewId, {
      status: hidden ? 'hidden' : 'visible',
      hiddenBy: hidden ? admin._id : undefined,
    });
    await ctx.db.insert('auditLog', {
      actorId: admin._id,
      action: hidden ? 'review.hide' : 'review.show',
      target: `reviews:${reviewId}`,
      createdAt: Date.now(),
    });
  },
});
