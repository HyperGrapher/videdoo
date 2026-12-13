import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useRouter } from '@tanstack/react-router';
import { useMutation } from 'convex/react';
import {
  CalendarPlusIcon,
  CalendarSyncIcon,
  FlagIcon,
  MessageCircleIcon,
  MoreHorizontalIcon,
  XCircleIcon,
} from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_BOOKING_POLICY,
  buildCalendar,
  canProposeTime,
  canStudentCancel,
  formatDayShort,
  formatTimeShort,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@videdoo/ui/components/ui/dialog';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { cn } from '@videdoo/ui/lib/utils';
import { ConfirmDialog } from '@videdoo/ui/patterns';
import { toast } from '@videdoo/ui/components/ui/toast';
import { SlotPicker } from '~/components/slot-picker';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';
import type { StudentLesson } from '~/lib/student-lessons';
import { useCurrentUser } from './current-user';

/** The student's time zone, UTC until the account has loaded. */
export function useTimeZone(): string {
  const state = useCurrentUser();
  return state.status === 'ready' ? state.user.timeZone : 'UTC';
}

/** "German with Anna Schmidt" and "German · 50 min · Trial". */
export function useLessonText() {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  return {
    title: (lesson: StudentLesson) =>
      t('lessons.title', { language: names(lesson.language), name: lesson.teacherName }),
    meta: (lesson: StudentLesson) =>
      [
        names(lesson.language),
        t('booking.minutes', { count: lesson.durationMin }),
        t(`lessons.kind.${lesson.kind}`),
      ].join(' · '),
  };
}

/** A date tile: the weekday on top, the day of the month large (spec §8.1 "date block"). */
export function DateBlock({ at, className }: { at: number; className?: string }) {
  const { i18n } = useTranslation('common');
  const timeZone = useTimeZone();
  const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone }).format(at);
  const day = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', timeZone }).format(at);
  return (
    <span
      aria-hidden="true"
      className={cn(
        'flex w-12 shrink-0 flex-col overflow-hidden rounded-lg border bg-card text-center',
        className,
      )}
    >
      <span className="bg-muted py-0.5 text-[0.65rem] font-semibold tracking-wide text-muted-foreground uppercase">
        {weekday}
      </span>
      <span className="py-1 text-base font-semibold tabular-nums">{day}</span>
    </span>
  );
}

/** "19:00–19:50" in the student's zone. */
export function useTimeRange() {
  const { i18n } = useTranslation('common');
  const timeZone = useTimeZone();
  return (lesson: Pick<StudentLesson, 'startsAt' | 'endsAt'>) =>
    `${formatTimeShort(lesson.startsAt, timeZone, i18n.language)}–${formatTimeShort(lesson.endsAt, timeZone, i18n.language)}`;
}

/** "Tue, Dec 15 · 19:00" in the student's zone. */
export function useDayTime() {
  const { i18n } = useTranslation('common');
  const timeZone = useTimeZone();
  return (at: number) =>
    `${formatDayShort(at, timeZone, i18n.language)} · ${formatTimeShort(at, timeZone, i18n.language)}`;
}

/**
 * Cancelling a lesson or withdrawing a request (same mutation as before). The title says what
 * comes back: the credits, or the lesson to the package. An error keeps the dialog open.
 */
export function CancelLessonDialog({
  lesson,
  open,
  onOpenChange,
}: {
  lesson: StudentLesson;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const cancel = useMutation(api.lessons.cancel);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const request = lesson.status === 'requested';
  const refund =
    lesson.packageId !== undefined
      ? t('lessonsPage.cancel.refundPackage')
      : t('lessonsPage.cancel.refundCredits', { credits: money.credits(lesson.priceCents) });
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setError(null);
        onOpenChange(next);
      }}
      title={t(request ? 'lessonsPage.cancel.titleRequest' : 'lessonsPage.cancel.title', {
        refund,
      })}
      description={t('lessons.cancelStudentInfo')}
      confirmLabel={request ? t('lessons.withdraw') : t('lessons.confirmCancel')}
      cancelLabel={t('lessons.keep')}
      confirmTestId="confirm-cancel"
      onConfirm={async () => {
        setError(null);
        try {
          await cancel({ lessonId: lesson._id as Id<'lessons'>, reason });
          toast({
            title: t(request ? 'lessonsPage.cancel.doneRequest' : 'lessonsPage.cancel.done'),
          });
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

/** Proposing another time (same mutation as before): a slot picker in a dialog. No fee. */
export function RescheduleDialog({
  lesson,
  open,
  onOpenChange,
}: {
  lesson: StudentLesson;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const { t } = useTranslation('common');
  const propose = useMutation(api.lessons.proposeTime);
  const [slot, setSlot] = useState<number | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-xl" data-testid="reschedule-dialog">
        <DialogHeader>
          <DialogTitle>{t('lessonsPage.reschedule.title')}</DialogTitle>
          <DialogDescription>{t('lessons.proposeInfo')}</DialogDescription>
        </DialogHeader>
        <SlotPicker
          teacherId={lesson.teacherId as Id<'users'>}
          durationMin={lesson.durationMin}
          selected={slot}
          onSelect={setSlot}
          idPrefix={`propose-${lesson._id}`}
        />
        {error ? (
          <p role="alert" className="text-sm text-destructive" data-testid="lesson-error">
            {error}
          </p>
        ) : null}
        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>
            {t('lessons.keep')}
          </Button>
          <Button
            variant="brand"
            disabled={busy || slot === null}
            data-testid="send-proposal"
            onClick={() => {
              if (slot === null) return;
              setBusy(true);
              setError(null);
              propose({ lessonId: lesson._id as Id<'lessons'>, startsAt: slot })
                .then(() => {
                  onOpenChange(false);
                  setSlot(null);
                  toast({ title: t('lessonsPage.reschedule.sent') });
                })
                .catch((failure: unknown) => {
                  const code = errorCode(failure) ?? 'UNKNOWN';
                  setError(
                    t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }),
                  );
                })
                .finally(() => setBusy(false));
            }}
          >
            {t('lessons.sendProposal')}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

/** Downloads one lesson as an `.ics` file (same event id as the calendar feed). */
function downloadIcs(lesson: StudentLesson, title: string) {
  const text = buildCalendar(
    [
      {
        uid: `lesson-${lesson._id}@videdoo`,
        sequence: 0,
        status: lesson.status === 'confirmed' ? 'CONFIRMED' : 'TENTATIVE',
        startsAt: lesson.startsAt,
        endsAt: lesson.endsAt,
        summary: title,
        url: `${window.location.origin}/lesson/${lesson._id}`,
        alarmMinutes: 10,
      },
    ],
    { name: 'videdoo', now: Date.now() },
  );
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'videdoo-lesson.ics';
  link.click();
  URL.revokeObjectURL(url);
}

/**
 * The row's overflow menu (spec §8.5): Reschedule, Cancel, Report a problem, Message teacher, Add
 * to calendar, each only when it applies.
 */
export function LessonMenu({ lesson, now }: { lesson: StudentLesson; now: number }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const router = useRouter();
  const text = useLessonText();
  const startConversation = useMutation(api.messages.start);
  const [dialog, setDialog] = useState<'cancel' | 'reschedule' | null>(null);
  const policy = money.policy?.booking ?? DEFAULT_BOOKING_POLICY;
  const proposalOpen = lesson.proposal !== undefined && lesson.proposal.expiresAt > now;
  const canCancel = canStudentCancel(lesson, now, policy);
  const canMove =
    canProposeTime(lesson, now, policy) && lesson.status === 'confirmed' && !proposalOpen;
  const canReport = lesson.status === 'awaiting_confirmation';
  const inCalendar =
    (lesson.status === 'confirmed' || lesson.status === 'requested') && lesson.endsAt > now;
  const title = text.title(lesson);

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
            <DropdownMenuItem onClick={() => setDialog('reschedule')} data-testid="propose">
              <CalendarSyncIcon aria-hidden="true" />
              {t('lessonsPage.menu.reschedule')}
            </DropdownMenuItem>
          ) : null}
          {canReport ? (
            <DropdownMenuItem
              onClick={() => void router.navigate({ href: `/lesson/${lesson._id}#confirm` })}
            >
              <FlagIcon aria-hidden="true" />
              {t('issues.report')}
            </DropdownMenuItem>
          ) : null}
          <DropdownMenuItem
            onClick={() =>
              void startConversation({ otherUserId: lesson.teacherId as Id<'users'> })
                .then((id) => router.navigate({ href: `/app/messages?c=${id}` }))
                .catch(() => toast({ title: t('messages.errors.generic'), priority: 'high' }))
            }
          >
            <MessageCircleIcon aria-hidden="true" />
            {t('lessonsPage.menu.message')}
          </DropdownMenuItem>
          {inCalendar ? (
            <DropdownMenuItem onClick={() => downloadIcs(lesson, title)}>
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
                {lesson.status === 'requested' ? t('lessons.withdraw') : t('lessons.cancel')}
              </DropdownMenuItem>
            </>
          ) : null}
        </DropdownMenuContent>
      </DropdownMenu>
      <CancelLessonDialog
        lesson={lesson}
        open={dialog === 'cancel'}
        onOpenChange={(open) => setDialog(open ? 'cancel' : null)}
      />
      {canMove || dialog === 'reschedule' ? (
        <RescheduleDialog
          lesson={lesson}
          open={dialog === 'reschedule'}
          onOpenChange={(open) => setDialog(open ? 'reschedule' : null)}
        />
      ) : null}
    </>
  );
}
