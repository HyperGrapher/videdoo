import type { NotificationKind } from '@videdoo/shared';
import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';

export interface NotificationData {
  name?: string;
  startsAt?: number;
  days?: number;
}

/** An in-app notification. The bell and e-mail delivery arrive in M5; this is the record they read. */
export async function notify(
  ctx: MutationCtx,
  userId: Id<'users'>,
  kind: NotificationKind,
  refs: { lessonId?: Id<'lessons'>; packageId?: Id<'packages'> } = {},
  data?: NotificationData,
) {
  await ctx.db.insert('notifications', {
    userId,
    kind,
    ...refs,
    ...(data ? { data } : {}),
    createdAt: Date.now(),
  });
}
