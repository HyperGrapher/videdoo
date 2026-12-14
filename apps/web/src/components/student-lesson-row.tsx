import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation } from 'convex/react';
import { VideoIcon } from 'lucide-react';
import { useState } from 'react';
import { Trans, useTranslation } from 'react-i18next';
import { DEFAULT_BOOKING_POLICY, canStudentCancel } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { cn } from '@videdoo/ui/lib/utils';
import { StatusBadge } from '@videdoo/ui/patterns';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { canJoin, type StudentLesson } from '~/lib/student-lessons';
import { useMoney } from '~/lib/use-money';
import { LessonCompletion } from './lesson-completion';
import { RouterLink } from './router-link';
import { DateBlock, LessonMenu, useLessonText, useTimeRange } from './student-lesson-parts';

const AFTER = new Set(['awaiting_confirmation', 'completed', 'in_issue', 'resolved']);

/**
 * One lesson on the student's Lessons page (spec §8.5): date block, title, time and status, one
 * primary action, and the rest in the overflow menu. A teacher's time proposal is answered in
 * the row; confirming, rating and problems are on the lesson page.
 */
export function StudentLessonRow({ lesson, now }: { lesson: StudentLesson; now: number }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const text = useLessonText();
  const range = useTimeRange();
  const respond = useMutation(api.lessons.respondToProposal);
  const startNow = useMutation(api.lessons.startNowForTesting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = lesson._id as Id<'lessons'>;
  const policy = money.policy?.booking ?? DEFAULT_BOOKING_POLICY;
  const proposal = lesson.proposal && lesson.proposal.expiresAt > now ? lesson.proposal : null;
  const cannotCancelYet =
    lesson.status === 'confirmed' &&
    lesson.startsAt > now &&
    !canStudentCancel(lesson, now, policy);

  const run = (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    action()
      .catch((failure: unknown) => {
        const code = errorCode(failure) ?? 'UNKNOWN';
        setError(t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
      })
      .finally(() => setBusy(false));
  };

  let primary: React.ReactNode = null;
  if (canJoin(lesson, now)) {
    primary = (
      <RouterLink
        href={`/lesson/${lesson._id}`}
        className={cn(
          buttonVariants({ variant: 'brand', size: 'sm' }),
          'animate-glow motion-reduce:animate-none',
        )}
        data-testid="join-room"
      >
        <VideoIcon aria-hidden="true" />
        {t('lessons.joinRoom')}
      </RouterLink>
    );
  } else if (AFTER.has(lesson.status)) {
    primary = (
      <RouterLink
        href={`/lesson/${lesson._id}`}
        className={buttonVariants({
          variant: lesson.status === 'awaiting_confirmation' ? 'brand' : 'outline',
          size: 'sm',
        })}
        data-testid="open-record"
      >
        {lesson.status === 'awaiting_confirmation'
          ? t('lessonsPage.confirmAndRate')
          : t('lessons.openRecord')}
      </RouterLink>
    );
  }

  return (
    <article
      aria-labelledby={`lesson-${lesson._id}`}
      className="flex flex-col gap-3 py-4"
      data-testid="lesson-card"
      data-status={lesson.status}
    >
      <div className="flex items-start gap-3">
        <DateBlock at={lesson.startsAt} />
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <h3 id={`lesson-${lesson._id}`} className="text-sm font-medium">
            <Trans
              t={t}
              i18nKey="lessons.titleLinked"
              values={{ language: names(lesson.language), name: lesson.teacherName }}
              components={{
                name: (
                  <RouterLink
                    href={`/teachers/${lesson.teacherProfileId}`}
                    className="underline-offset-4 hover:underline"
                  />
                ),
              }}
            />
          </h3>
          <p className="text-caption text-muted-foreground" data-testid="lesson-time">
            <span className="sr-only">{money.dateTime(lesson.startsAt)} · </span>
            {range(lesson)} · {text.meta(lesson)} · {money.credits(lesson.priceCents)}
          </p>
          {lesson.status === 'requested' && lesson.requestExpiresAt ? (
            <p className="text-caption text-muted-foreground">
              {t('lessons.waitingUntil', { time: money.dateTime(lesson.requestExpiresAt) })}
            </p>
          ) : null}
          {(lesson.status === 'cancelled_by_student' ||
            lesson.status === 'cancelled_by_teacher' ||
            lesson.status === 'declined') &&
          lesson.cancelReason ? (
            <p className="text-caption text-muted-foreground">
              {t('lessons.reason')}: {lesson.cancelReason}
            </p>
          ) : null}
          {cannotCancelYet ? (
            <p className="text-caption text-muted-foreground">{t('lessons.cannotCancelSoon')}</p>
          ) : null}
        </div>
        <span data-testid="lesson-status" className="shrink-0">
          <StatusBadge kind="lesson" status={lesson.status} />
        </span>
        <LessonMenu lesson={lesson} now={now} />
      </div>

      {proposal ? (
        <div
          className="ml-15 rounded-lg border bg-warning-soft/40 p-3 text-sm"
          data-testid="lesson-proposal"
        >
          <p>
            {t(
              proposal.by === 'teacher' ? 'lessons.proposalFromOther' : 'lessons.proposalFromYou',
              {
                name: lesson.teacherName,
                time: money.dateTime(proposal.startsAt),
              },
            )}
          </p>
          <p className="text-muted-foreground">
            {t('lessons.proposalUntil', { time: money.dateTime(proposal.expiresAt) })}
          </p>
          {proposal.by === 'teacher' ? (
            <div className="mt-2 flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="brand"
                disabled={busy}
                onClick={() => run(() => respond({ lessonId: id, accept: true }))}
              >
                {t('lessons.acceptTime')}
              </Button>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => run(() => respond({ lessonId: id, accept: false }))}
              >
                {lesson.status === 'requested'
                  ? t('lessons.declineTimeCancels')
                  : t('lessons.declineTime')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {primary ||
      (__TEST_UI__ && (lesson.status === 'requested' || lesson.status === 'confirmed')) ? (
        <div className="ml-15 flex flex-wrap items-center gap-2">
          {primary}
          {__TEST_UI__ && (lesson.status === 'requested' || lesson.status === 'confirmed') ? (
            <>
              <Button
                size="sm"
                variant="outline"
                disabled={busy}
                onClick={() => run(() => startNow({ lessonId: id }))}
                data-testid="start-now"
              >
                {t('lessons.startNow')}
              </Button>
              <span className="text-xs text-muted-foreground">{t('lessons.startNowHint')}</span>
            </>
          ) : null}
        </div>
      ) : null}
      <div className="ml-15 empty:hidden">
        <LessonCompletion lesson={lesson} viewer="student" only="absence" />
      </div>
      {error ? (
        <p className="ml-15 text-sm text-destructive" role="alert" data-testid="lesson-error">
          {error}
        </p>
      ) : null}
    </article>
  );
}
