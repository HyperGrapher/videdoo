import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { ChevronRightIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { LessonRecordPage } from '@videdoo/call';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { PageHeader, SectionCard, StatusBadge } from '@videdoo/ui/patterns';
import { bookingHref } from '~/lib/booking-link';
import { LessonCompletion } from './lesson-completion';
import { MessageButton } from './message-button';
import { RouterLink } from './router-link';
import { useDayTime, useLessonText, useTimeRange } from './student-lesson-parts';

/** Lessons that never took place. */
export const NOT_HELD = new Set([
  'cancelled_by_student',
  'cancelled_by_teacher',
  'declined',
  'expired',
]);

const RAIL_TITLE: Record<string, string> = {
  awaiting_confirmation: 'lessonPage.confirmTitle',
  in_issue: 'lessonPage.issueTitle',
  completed: 'lessonPage.afterTitle',
  resolved: 'lessonPage.afterTitle',
};

/**
 * A lesson that is over, in the student shell (design spec §8.6): breadcrumb, title and status;
 * recording and notes; confirm and rate (or the problem report) and the saved chat in the rail.
 */
export function FinishedLesson({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t } = useTranslation('common');
  const lessons = useQuery(api.lessons.listMine);
  const lesson = lessons?.find((row) => row._id === lessonId);
  const text = useLessonText();
  const dayTime = useDayTime();
  const range = useTimeRange();
  const railTitle = lesson ? RAIL_TITLE[lesson.status] : undefined;

  const header = (
    <PageHeader
      breadcrumb={
        <nav aria-label={t('lessonPage.breadcrumbLabel')}>
          <ol className="flex items-center gap-1 text-sm text-muted-foreground">
            <li>
              <RouterLink
                href="/app/lessons?tab=past"
                className="hover:text-foreground hover:underline"
              >
                {t('lessonPage.breadcrumb')}
              </RouterLink>
            </li>
            <li aria-hidden="true">
              <ChevronRightIcon className="size-3.5" />
            </li>
            <li aria-current="page" className="truncate text-foreground">
              {lesson ? text.title(lesson) : null}
            </li>
          </ol>
        </nav>
      }
      title={lesson ? text.title(lesson) : t('call.ended')}
      subtitle={
        lesson ? `${dayTime(lesson.startsAt)} · ${range(lesson)} · ${text.meta(lesson)}` : undefined
      }
      actions={
        lesson ? (
          <>
            <span data-testid="lesson-page-status" data-status={lesson.status}>
              <StatusBadge kind="lesson" status={lesson.status} />
            </span>
            <MessageButton userId={lesson.teacherId as Id<'users'>} area="app" />
          </>
        ) : null
      }
    />
  );

  // A lesson that never took place has no recording, notes or chat to show: its details instead.
  if (lesson && NOT_HELD.has(lesson.status)) {
    return (
      <div className="flex flex-col gap-4" data-testid="lesson-not-held">
        {header}
        <SectionCard title={t('lessonPage.notHeldTitle')} contentClassName="gap-3">
          <p className="text-sm">{t(`lessonPage.notHeld.${lesson.status}`)}</p>
          {lesson.cancelReason ? (
            <p className="text-sm text-muted-foreground">
              {t('lessons.reason')}: {lesson.cancelReason}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <RouterLink
              href={bookingHref(lesson.teacherProfileId)}
              className={buttonVariants({ variant: 'brand' })}
            >
              {t('lessonPage.bookAnother')}
            </RouterLink>
            <RouterLink href="/app/wallet" className={buttonVariants({ variant: 'outline' })}>
              {t('lessonPage.seeWallet')}
            </RouterLink>
          </div>
        </SectionCard>
      </div>
    );
  }

  return (
    <LessonRecordPage
      lessonId={lessonId}
      header={header}
      rail={
        lesson && railTitle ? (
          <SectionCard title={t(railTitle)} contentClassName="gap-3">
            <div className="flex flex-col gap-3" data-testid="lesson-completion">
              <LessonCompletion lesson={lesson} viewer="student" only="after" />
            </div>
          </SectionCard>
        ) : null
      }
    />
  );
}
