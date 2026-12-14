import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { CalendarSyncIcon, CheckIcon, XIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { BASIS_POINTS, formatTimeShort } from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button } from '@videdoo/ui/components/ui/button';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { toast } from '@videdoo/ui/components/ui/toast';
import { cn } from '@videdoo/ui/lib/utils';
import {
  ConfirmDialog,
  CountdownRing,
  PersonAvatar,
  TimeInZones,
  countdownTone,
  formatRemaining,
  type CountdownTone,
} from '@videdoo/ui/patterns';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { waitsForStudent, type TeacherLesson } from '~/lib/teacher-lessons';
import { useMoney } from '~/lib/use-money';
import { RescheduleDialog, useTimeZone } from './student-lesson-parts';

const expiryTone: Record<CountdownTone, string> = {
  neutral: 'text-foreground',
  warning: 'text-warning-soft-foreground',
  danger: 'text-destructive',
};

export type LessonDetails = FunctionReturnType<typeof api.teacher.lessonDetails>;
export type LessonDetail = LessonDetails['lessons'][string];

/** "joined 3 days ago", in the UI language. */
function useJoined() {
  const { i18n } = useTranslation('common');
  return (joinedAt: number, now: number) => {
    const format = new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto' });
    const days = Math.round((joinedAt - now) / 86_400_000);
    if (days > -31) return format.format(days, 'day');
    if (days > -365) return format.format(Math.round(days / 30), 'month');
    return format.format(Math.round(days / 365), 'year');
  };
}

/**
 * One booking request for the teacher (design spec §9.2): who asks, what they learn and why, the
 * time in both zones, what the teacher earns, how long is left, and Accept / Suggest another time
 * / Decline. Same mutations as before. `onAccepted` lets the dashboard count the new lesson.
 */
export function RequestCard({
  lesson,
  detail,
  now,
  headingLevel = 3,
}: {
  lesson: TeacherLesson;
  /** From `teacher.lessonDetails`; undefined while it loads. */
  detail: LessonDetail | undefined;
  now: number;
  headingLevel?: 2 | 3;
}) {
  const { t, i18n } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const timeZone = useTimeZone();
  const joined = useJoined();
  const accept = useMutation(api.lessons.accept);
  const [dialog, setDialog] = useState<'decline' | 'propose' | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const id = lesson._id as Id<'lessons'>;
  const Heading = `h${headingLevel}` as const;
  const name = lesson.studentName;
  const waiting = waitsForStudent(lesson, now);
  const expiresAt = lesson.requestExpiresAt ?? lesson.startsAt;

  const failed = (failure: unknown) => {
    const code = errorCode(failure) ?? 'UNKNOWN';
    setError(t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
  };

  const onAccept = () => {
    setBusy(true);
    setError(null);
    accept({ lessonId: id })
      .then(() =>
        toast({
          title: t('requests.accepted', { name }),
          description: money.dateTime(lesson.startsAt),
        }),
      )
      .catch(failed)
      .finally(() => setBusy(false));
  };

  const commission = detail ? detail.commissionRateBp / (BASIS_POINTS / 100) : null;
  const range = `${formatTimeShort(lesson.startsAt, timeZone, i18n.language)}–${formatTimeShort(lesson.endsAt, timeZone, i18n.language)}`;

  return (
    <article
      aria-labelledby={`request-${lesson._id}`}
      className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5"
      data-testid="lesson-card"
      data-status={lesson.status}
    >
      <div className="flex items-start gap-3">
        <PersonAvatar person={{ name }} size="lg" />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
            <Heading id={`request-${lesson._id}`} className="text-subheading font-semibold">
              {name}
            </Heading>
            <span className="sr-only" data-testid="lesson-status">
              {t(`lessons.status.${lesson.status}`)}
            </span>
            {lesson.kind === 'trial' ? (
              <Badge variant="brand">{t('lessons.kind.trial')}</Badge>
            ) : null}
            {lesson.kind === 'package' ? (
              <Badge variant="secondary">{t('lessons.kind.package')}</Badge>
            ) : null}
            {detail && detail.lessonsBefore === 0 ? (
              <Badge variant="success">{t('requests.newStudent')}</Badge>
            ) : null}
          </div>
          <p className="text-caption text-muted-foreground">
            {detail ? (
              detail.lessonsBefore === 0 ? (
                t('requests.joined', { when: joined(detail.studentJoinedAt, now) })
              ) : (
                t('requests.lessonsWithYou', { count: detail.lessonsBefore })
              )
            ) : (
              <Skeleton className="inline-block h-3 w-28 align-middle" />
            )}
          </p>
        </div>
        <div
          className={cn('flex shrink-0 items-center gap-2', waiting && 'opacity-60')}
          data-testid="request-expiry"
        >
          <p className="text-right text-caption leading-tight" aria-hidden="true">
            <span className="block text-muted-foreground">{t('requests.expiresIn')}</span>
            <span
              className={cn(
                'font-semibold tabular-nums',
                expiryTone[countdownTone(expiresAt - now)],
              )}
            >
              {formatRemaining(expiresAt - now, t)}
            </span>
          </p>
          <CountdownRing
            until={expiresAt}
            total={Math.max(1, expiresAt - lesson.createdAt)}
            now={now}
            size={40}
            showTime={false}
          />
        </div>
      </div>

      <dl className="grid grid-cols-[5.5rem_minmax(0,1fr)] gap-x-3 gap-y-2 text-sm sm:grid-cols-[8rem_minmax(0,1fr)]">
        <dt className="text-muted-foreground">{t('requests.when')}</dt>
        <dd data-testid="lesson-time">
          <TimeInZones
            at={lesson.startsAt}
            timeZone={timeZone}
            other={detail ? { name, timeZone: detail.studentTimeZone } : undefined}
          />
          <span className="text-muted-foreground">
            {' · '}
            {range} · {t('booking.minutes', { count: lesson.durationMin })}
          </span>
        </dd>
        {lesson.learningSnapshot ? (
          <>
            <dt className="text-muted-foreground">{t('lessons.learning')}</dt>
            <dd>
              {t('lessons.learningLine', {
                language: names(lesson.learningSnapshot.language),
                level: t(`learning.levels.${lesson.learningSnapshot.level}`),
              })}
              {lesson.learningSnapshot.goals ? (
                <span className="block text-muted-foreground">{lesson.learningSnapshot.goals}</span>
              ) : null}
              {detail && detail.studentLearning.length > 1 ? (
                <span className="block text-caption text-muted-foreground">
                  {t('requests.alsoLearning', {
                    languages: detail.studentLearning
                      .filter((code) => code !== lesson.learningSnapshot?.language)
                      .map(names)
                      .join(', '),
                  })}
                </span>
              ) : null}
            </dd>
          </>
        ) : (
          <>
            <dt className="text-muted-foreground">{t('requests.language')}</dt>
            <dd>{names(lesson.language)}</dd>
          </>
        )}
        <dt className="text-muted-foreground">{t('requests.price')}</dt>
        <dd data-testid="request-price">
          {money.credits(lesson.priceCents)}
          <span className="text-muted-foreground">
            {' · '}
            {detail === undefined ? (
              <Skeleton className="inline-block h-3 w-32 align-middle" />
            ) : commission === 0 ? (
              t('requests.noCommission')
            ) : (
              t('requests.youEarn', {
                amount: money.credits(detail.earnCents),
                percent: commission,
              })
            )}
          </span>
        </dd>
      </dl>

      {lesson.requestNote ? (
        <blockquote className="border-l-2 border-brand/50 pl-3 text-sm">
          <p className="whitespace-pre-line" data-testid="lesson-note">
            {lesson.requestNote}
          </p>
        </blockquote>
      ) : null}

      {waiting && lesson.proposal ? (
        <p
          className="rounded-lg bg-info-soft p-3 text-sm text-info-soft-foreground"
          data-testid="lesson-proposal"
        >
          {t('lessons.proposalFromYou', { name, time: money.dateTime(lesson.proposal.startsAt) })}{' '}
          {t('lessons.proposalUntil', { time: money.dateTime(lesson.proposal.expiresAt) })}
        </p>
      ) : null}

      {error ? (
        <p className="text-sm text-destructive" role="alert" data-testid="lesson-error">
          {error}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center gap-2">
        <Button variant="brand" disabled={busy} onClick={onAccept} data-testid="accept">
          <CheckIcon aria-hidden="true" />
          {t('lessons.accept')}
        </Button>
        {!waiting ? (
          <Button
            variant="outline"
            disabled={busy}
            onClick={() => setDialog('propose')}
            data-testid="propose"
          >
            <CalendarSyncIcon aria-hidden="true" />
            {t('requests.suggest')}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          disabled={busy}
          onClick={() => setDialog('decline')}
          data-testid="decline"
          className="sm:ml-auto"
        >
          <XIcon aria-hidden="true" />
          {t('lessons.decline')}
        </Button>
      </div>

      <DeclineDialog
        lesson={lesson}
        open={dialog === 'decline'}
        onOpenChange={(open) => setDialog(open ? 'decline' : null)}
      />
      {dialog === 'propose' ? (
        <RescheduleDialog
          lesson={lesson}
          open
          onOpenChange={(open) => setDialog(open ? 'propose' : null)}
          title={t('requests.suggestTitle', { name })}
          sentMessage={t('requests.suggestSent', { name })}
        />
      ) : null}
    </article>
  );
}

/** Declining (same mutation as before) asks first and takes an optional reason for the student. */
function DeclineDialog({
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
  const decline = useMutation(api.lessons.decline);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  return (
    <ConfirmDialog
      open={open}
      onOpenChange={(next) => {
        setError(null);
        onOpenChange(next);
      }}
      title={t('requests.declineTitle', { name: lesson.studentName })}
      description={t('requests.declineBody', { credits: money.credits(lesson.priceCents) })}
      confirmLabel={t('lessons.decline')}
      cancelLabel={t('lessons.keep')}
      tone="destructive"
      confirmTestId="confirm-decline"
      onConfirm={async () => {
        setError(null);
        try {
          await decline({ lessonId: lesson._id as Id<'lessons'>, reason });
          toast({ title: t('requests.declined', { name: lesson.studentName }) });
        } catch (failure) {
          const code = errorCode(failure) ?? 'UNKNOWN';
          setError(t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
          throw failure;
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor={`decline-reason-${lesson._id}`}>
          {t('lessons.reasonOptional')}
        </FieldLabel>
        <Input
          id={`decline-reason-${lesson._id}`}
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

/** Same shape as a request card while the requests load. */
export function RequestCardSkeleton() {
  return (
    <div className="flex flex-col gap-4 rounded-xl border bg-card p-4 sm:p-5" aria-hidden="true">
      <div className="flex items-start gap-3">
        <Skeleton className="size-10 rounded-full" />
        <div className="flex flex-1 flex-col gap-2">
          <Skeleton className="h-4 w-40" />
          <Skeleton className="h-3 w-28" />
        </div>
        <Skeleton className="h-10 w-24 rounded-lg" />
      </div>
      <div className="flex flex-col gap-2">
        <Skeleton className="h-3.5 w-3/4" />
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3.5 w-2/3" />
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-9 w-24" />
        <Skeleton className="h-9 w-44" />
      </div>
    </div>
  );
}
