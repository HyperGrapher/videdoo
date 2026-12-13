import type { NotificationKind } from '@videdoo/shared';
import { internal } from '../_generated/api';
import type { Id } from '../_generated/dataModel';
import type { MutationCtx } from '../_generated/server';
import { kindSendsEmail } from './email';

export interface NotificationData {
  name?: string;
  startsAt?: number;
  days?: number;
  /** For the recording deadline: hours left to upload. */
  hours?: number;
  /** For reminders: 1440, 60 or 10. */
  minutesBefore?: number;
}

/** An in-app notification (the bell reads it) and, for most kinds, an e-mail sent by emails.sendNotification. */
export async function notify(
  ctx: MutationCtx,
  userId: Id<'users'>,
  kind: NotificationKind,
  refs: {
    lessonId?: Id<'lessons'>;
    packageId?: Id<'packages'>;
    conversationId?: Id<'conversations'>;
  } = {},
  data?: NotificationData,
) {
  const notificationId = await ctx.db.insert('notifications', {
    userId,
    kind,
    ...refs,
    ...(data ? { data } : {}),
    createdAt: Date.now(),
  });
  if (kindSendsEmail(kind)) {
    await ctx.scheduler.runAfter(0, internal.emails.sendNotification, { notificationId });
  }
}
