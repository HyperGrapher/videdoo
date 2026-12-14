import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useRouter } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import {
  CalendarPlusIcon,
  CalendarSyncIcon,
  MessageCircleIcon,
  MonitorPlayIcon,
  MoreHorizontalIcon,
  UsersIcon,
  GlobeIcon,
  XCircleIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_BOOKING_POLICY, canProposeTime, canTeacherCancel } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { toast } from '@videdoo/ui/components/ui/toast';
import { cn } from '@videdoo/ui/lib/utils';
import { ConfirmDialog, StatusBadge } from '@videdoo/ui/patterns';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { downloadLessonIcs } from '~/lib/lesson-ics';
import { desktopLessonLink, inStartWindow, type TeacherLesson } from '~/lib/teacher-lessons';
import { useMoney } from '~/lib/use-money';
import { LessonCompletion } from './lesson-completion';
import { RouterLink } from './router-link';
import { DateBlock, RescheduleDialog, useTimeRange } from './student-lesson-parts';

const AFTER = new Set(['awaiting_confirmation', 'completed', 'in_issue', 'resolved']);

/**
 * One lesson on the teacher's Lessons page (spec §9.3): the student's row shape plus attendance
 * and the recording, Start in desktop app inside the start window, the rest in the menu.
 */
export function TeacherLessonRow({ lesson, now }: { lesson: TeacherLesson; now: number }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const range = useTimeRange();
  const respond = useMutation(api.lessons.respondToProposal);
  const startNow = useMutation(api.lessons.startNowForTesting);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = lesson._id as Id<'lessons'>;
  const proposal = lesson.proposal && lesson.proposal.expiresAt > now ? lesson.proposal : null;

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

  const meta = [
    names(lesson.language),
    t('booking.minutes', { count: lesson.durationMin }),
    t(`lessons.kind.${lesson.kind}`),
  ].join(' · ');

  let primary: React.ReactNode = null;
  if (inStartWindow(lesson, now)) {
    primary = (
      <>
        <a
          href={desktopLessonLink(lesson._id)}
          className={cn(
            buttonVariants({ variant: 'brand', size: 'sm' }),
            'animate-glow motion-reduce:animate-none',
          )}
          data-testid="start-desktop"
        >
          <MonitorPlayIcon aria-hidden="true" />
          {t('teachLessons.startDesktop')}
        </a>
        <RouterLink
          href={`/studio/${lesson._id}`}
          className={buttonVariants({ variant: 'outline', size: 'sm' })}
          data-testid="start-browser"
        >
          <GlobeIcon aria-hidden="true" />
          {t('teachLessons.startBrowser')}
        </RouterLink>
      </>
    );
  } else if (AFTER.has(lesson.status)) {
    primary = (
      <RouterLink
        href={`/studio/${lesson._id}`}
        className={buttonVariants({ variant: 'outline', size: 'sm' })}
        data-testid="open-record"
      >
        {t('lessons.openRecord')}
      </RouterLink>
    );
  }
  const testStart = __TEST_UI__ && (lesson.status === 'requested' || lesson.status === 'confirmed');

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
            {t('lessons.title', { language: names(lesson.language), name: lesson.studentName })}
          </h3>
          <p className="text-caption text-muted-foreground" data-testid="lesson-time">
            <span className="sr-only">{money.dateTime(lesson.startsAt)} · </span>
            {range(lesson)} · {meta} · {money.credits(lesson.priceCents)}
          </p>
          <LessonFacts lesson={lesson} now={now} />
          {(lesson.status === 'cancelled_by_student' ||
            lesson.status === 'cancelled_by_teacher' ||
            lesson.status === 'declined') &&
          lesson.cancelReason ? (
            <p className="text-caption text-muted-foreground">
              {t('lessons.reason')}: {lesson.cancelReason}
            </p>
          ) : null}
        </div>
        <span data-testid="lesson-status" className="shrink-0">
          <StatusBadge kind="lesson" status={lesson.status} />
        </span>
        <TeacherLessonMenu lesson={lesson} now={now} />
      </div>

      {proposal ? (
        <div
          className="ml-15 rounded-lg border bg-warning-soft/40 p-3 text-sm"
          data-testid="lesson-proposal"
        >
          <p>
            {t(
              proposal.by === 'student' ? 'lessons.proposalFromOther' : 'lessons.proposalFromYou',
              {
                name: lesson.studentName,
                time: money.dateTime(proposal.startsAt),
              },
            )}
          </p>
          <p className="text-muted-foreground">
            {t('lessons.proposalUntil', { time: money.dateTime(proposal.expiresAt) })}
          </p>
          {proposal.by === 'student' ? (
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
                {t('lessons.declineTime')}
              </Button>
            </div>
          ) : null}
        </div>
      ) : null}

      {primary || testStart ? (
        <div className="ml-15 flex flex-wrap items-center gap-2">
          {primary}
          {testStart ? (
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
        <LessonCompletion lesson={lesson} viewer="teacher" />
      </div>
      {error ? (
        <p className="ml-15 text-sm text-destructive" role="alert" data-testid="lesson-error">
          {error}
        </p>
      ) : null}
    </article>
  );
}

/**
 * Attendance and the recording, in words (no colour-only status). Read per row, and only once the
 * lesson has started, so the attendance pings of one live lesson re-run just this small query.
 */
function LessonFacts({ lesson, now }: { lesson: TeacherLesson; now: number }) {
  const { t } = useTranslation('common');
  const started = lesson.startsAt <= now && lesson.status !== 'requested';
  const detail = useQuery(
    api.teacher.lessonFacts,
    started ? { lessonId: lesson._id as Id<'lessons'> } : 'skip',
  );
  if (!detail) return null;
  const recording = detail.recording;
  if (!detail.attendance && !recording) return null;
  const percent =
    recording?.status === 'uploading' && recording.bytesTotal
      ? Math.min(100, Math.floor((recording.bytesUploaded / recording.bytesTotal) * 100))
      : null;
  return (
    <p className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption">
      {detail.attendance ? (
        <span
          className={cn(
            'inline-flex items-center gap-1',
            detail.attendance === 'both' ? 'text-muted-foreground' : 'text-warning-soft-foreground',
          )}
          data-testid="lesson-attendance"
        >
          <UsersIcon aria-hidden="true" className="size-3.5" />
          {t(`teachLessons.attendance.${detail.attendance}`, { name: lesson.studentName })}
        </span>
      ) : null}
      {recording && recording.status !== 'deleted' ? (
        <span className="inline-flex items-center gap-1.5" data-testid="lesson-recording">
          <StatusBadge kind="recording" status={recording.status} />
          {percent !== null ? (
            <span className="tabular-nums text-muted-foreground">{percent}%</span>
          ) : null}
        </span>
      ) : null}
    </p>
  );
}

/** Suggest another time, Message, Add to calendar and Cancel, each only when it applies. */
function TeacherLessonMenu({ lesson, now }: { lesson: TeacherLesson; now: number }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const router = useRouter();
  const names = useLanguageNames();
  const startConversation = useMutation(api.messages.start);
  const [dialog, setDialog] = useState<'cancel' | 'propose' | null>(null);
  const policy = money.policy?.booking ?? DEFAULT_BOOKING_POLICY;
  const proposalOpen = lesson.proposal !== undefined && lesson.proposal.expiresAt > now;
  const canMove = canProposeTime(lesson, now, policy) && !proposalOpen;
  const canCancel = canTeacherCancel(lesson, now);
  const inCalendar = lesson.status === 'confirmed' && lesson.endsAt > now;
  const title = t('lessons.title', { language: names(lesson.language), name: lesson.studentName });

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          render={
            <Button
              variant="ghost"
              size="icon-sm"
              aria-label={t('lessonsPage.moreActions', { lesson: title })}
              data-testid="lesson-menu"
            />
          }
        >
          <MoreHorizontalIcon aria-hidden="true" />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="end" className="w-56">
          {canMove ? (
            <DropdownMenuItem onClick={() => setDialog('propose')} data-testid="propose">
              <CalendarSyncIcon aria-hidden="true" />
              {t('requests.suggest')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onClick={() =>
              void startConversation({ otherUserId: lesson.studentId as Id<'users'> })
                .then((id) => router.navigate({ href: `/teach/messages?c=${id}` }))
                .catch(() => toast({ title: t('messages.errors.generic'), priority: 'high' }))
            }
          >
            <MessageCircleIcon aria-hidden="true" />
            {t('teachLessons.message')}
          </DropdownMenuItem>
          {inCalendar ? (
            <DropdownMenuItem
              onClick={() =>
                downloadLessonIcs({
                  id: lesson._id,
                  startsAt: lesson.startsAt,
                  endsAt: lesson.endsAt,
                  title,
                  confirmed: true,
                })
              }
            >
              <CalendarPlusIcon aria-hidden="true" />
              {t('lessonsPage.menu.calendar')}
            </DropdownMenuItem>
          ) : null}
          {canCancel ? (
            <>
              <DropdownMenuSeparator />
              <DropdownMenuItem
                variant="destructive"
                onClick={() => setDialog('cancel')}
                data-testid="cancel"
              >
                <XCircleIcon aria-hidden="true" />
                {t('lessons.cancel')}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      {canCancel || dialog === 'cancel' ? (
        <TeacherCancelDialog
          lesson={lesson}
          open={dialog === 'cancel'}
          onOpenChange={(open) => setDialog(open ? 'cancel' : null)}
        />
      ) : null}
      {dialog === 'propose' ? (
        <RescheduleDialog
          lesson={lesson}
          open
          onOpenChange={(open) => setDialog(open ? 'propose' : null)}
          title={t('requests.suggestTitle', { name: lesson.studentName })}
          sentMessage={t('requests.suggestSent', { name: lesson.studentName })}
        />
      ) : null}
    </>
  );
}

/** The teacher can cancel at any time; the student gets everything back (same mutation). */
function TeacherCancelDialog({
  lesson,
  open,
  onOpenChange,
}: {
  lesson: TeacherLesson;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const cancel = useMutation(api.lessons.cancel);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const refund =
    lesson.packageId !== undefined
      ? t('teachLessons.cancel.refundPackage', { name: lesson.studentName })
      : t('teachLessons.cancel.refundCredits', {
          name: lesson.studentName,
          credits: money.credits(lesson.priceCents),
        });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setError(null);
        onOpenChange(next);
      }}
      title={t('teachLessons.cancel.title', { refund })}
      description={t('lessons.cancelTeacherInfo')}
      confirmLabel={t('lessons.confirmCancel')}
      cancelLabel={t('lessons.keep')}
      confirmTestId="confirm-cancel"
      onConfirm={async () => {
        setError(null);
        try {
          await cancel({ lessonId: lesson._id as Id<'lessons'>, reason });
          toast({ title: t('lessonsPage.cancel.done') });
        } catch (failure) {
          const code = errorCode(failure) ?? 'UNKNOWN';
          setError(t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
          throw failure;
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor={`reason-${lesson._id}`}>{t('lessons.reasonOptional')}</FieldLabel>
        <Input
          id={`reason-${lesson._id}`}
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {error ? (
        <p role="alert" className="text-sm text-destructive" data-testid="lesson-error">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
