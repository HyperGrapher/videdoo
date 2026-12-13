import type { Doc } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { lessonError } from './lessonOps';

export function assertStars(stars: number): void {
  if (!Number.isInteger(stars) || stars < 1 || stars > 5) throw lessonError('INVALID_RATING');
}

/** The student's private rating of one lesson; saying it again replaces it. */
export async function saveRating(ctx: MutationCtx, lesson: Doc<'lessons'>, stars: number) {
  assertStars(stars);
  const existing = await ctx.db
    .query('lessonRatings')
    .withIndex('by_lesson', (q) => q.eq('lessonId', lesson._id))
    .unique();
  if (existing) {
    await ctx.db.patch(existing._id, { stars });
    return;
  }
  await ctx.db.insert('lessonRatings', {
    lessonId: lesson._id,
    studentId: lesson.studentId,
    teacherId: lesson.teacherId,
    stars,
    createdAt: Date.now(),
  });
}
