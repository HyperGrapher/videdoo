import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation } from 'convex/react';
import type { FunctionReturnType } from 'convex/server';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { Link } from '@tanstack/react-router';
import { Trans, useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  DEFAULT_BOOKING_POLICY,
  DEFAULT_CALL_POLICY,
  canProposeTime,
  canStudentCancel,
  canTeacherCancel,
} from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { RouterLink } from '~/components/router-link';
import { LessonCompletion } from '~/components/lesson-completion';
import { MessageButton } from '~/components/message-button';
import { SlotPicker } from '~/components/slot-picker';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { useNow } from '~/lib/use-now';
import { useMoney } from '~/lib/use-money';

export type LessonRow = FunctionReturnType<typeof api.lessons.listMine>[number];
type Viewer = 'student' | 'teacher';

const reasonSchema = z.object({ reason: z.string().max(300) });
type ReasonForm = z.infer<typeof reasonSchema>;

/** One lesson with the actions its status and viewer allow (plan/03 state machine). */
export function LessonCard({ lesson, viewer }: { lesson: LessonRow; viewer: Viewer }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const accept = useMutation(api.lessons.accept);
  const decline = useMutation(api.lessons.decline);
  const cancel = useMutation(api.lessons.cancel);
  const respond = useMutation(api.lessons.respondToProposal);
  const propose = useMutation(api.lessons.proposeTime);
  const startNow = useMutation(api.lessons.startNowForTesting);

  const [mode, setMode] = useState<'idle' | 'cancel' | 'propose'>('idle');
  const [slot, setSlot] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const { register, handleSubmit } = useForm<ReasonForm>({
    resolver: zodResolver(reasonSchema),
    defaultValues: { reason: '' },
  });

  const policy = money.policy?.booking ?? DEFAULT_BOOKING_POLICY;
  const now = useNow();
  const other = viewer === 'student' ? lesson.teacherName : lesson.studentName;
  const proposal = lesson.proposal && lesson.proposal.expiresAt > now ? lesson.proposal : null;
  const proposedByOther = proposal !== null && proposal.by !== viewer;

  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    setBusy(true);
    try {
      await action();
      setMode('idle');
      setSlot(null);
    } catch (e) {
      const code = errorCode(e) ?? 'UNKNOWN';
      setError(t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
    } finally {
      setBusy(false);
    }
  };

  const id = lesson._id as Id<'lessons'>;
  const canCancel =
    viewer === 'student' ? canStudentCancel(lesson, now, policy) : canTeacherCancel(lesson, now);
  const studentCannotCancelYet =
    viewer === 'student' && lesson.status === 'confirmed' && !canCancel && lesson.startsAt > now;
  // The room opens 10 minutes before the start and closes after the end plus the grace. Teachers
  // teach from the Windows app; the browser studio is for development.
  const canJoinRoom =
    (lesson.status === 'confirmed' || lesson.status === 'live') &&
    now >= lesson.startsAt - DEFAULT_CALL_POLICY.roomOpenMin * 60_000 &&
    now < lesson.endsAt + DEFAULT_CALL_POLICY.endGraceMin * 60_000 &&
    (viewer === 'student' || __TEST_UI__);
  // After the lesson its page shows the recording, the notes and the saved chat (M8, M12).
  const hasRecord =
    lesson.status === 'awaiting_confirmation' ||
    lesson.status === 'completed' ||
    lesson.status === 'in_issue' ||
    lesson.status === 'resolved';
  const canMove =
    canProposeTime(lesson, now, policy) && (viewer === 'teacher' || lesson.status === 'confirmed');

  return (
    <Card data-testid="lesson-card" data-status={lesson.status}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div>
            <h3 className="font-medium">
              {viewer === 'student' ? (
                <Trans
                  t={t}
                  i18nKey="lessons.titleLinked"
                  values={{ language: names(lesson.language), name: other }}
                  components={{
                    name: (
                      <RouterLink
                        href={`/teachers/${lesson.teacherProfileId}`}
                        className="underline underline-offset-4"
                      />
                    ),
                  }}
                />
              ) : (
                t('lessons.title', { language: names(lesson.language), name: other })
              )}
            </h3>
            <p className="text-sm text-muted-foreground" data-testid="lesson-time">
              {money.dateTime(lesson.startsAt)} ·{' '}
              {t('booking.minutes', { count: lesson.durationMin })} ·{' '}
              {t(`lessons.kind.${lesson.kind}`)} · {money.credits(lesson.priceCents)}
            </p>
          </div>
          <Badge
            variant={lesson.status === 'confirmed' ? 'default' : 'secondary'}
            data-testid="lesson-status"
          >
            {t(`lessons.status.${lesson.status}`)}
          </Badge>
        </div>

        {lesson.status === 'requested' && lesson.requestExpiresAt ? (
          <p className="text-sm">
            {t(viewer === 'teacher' ? 'lessons.answerBy' : 'lessons.waitingUntil', {
              time: money.dateTime(lesson.requestExpiresAt),
            })}
          </p>
        ) : null}

        {viewer === 'teacher' && (lesson.requestNote || lesson.learningSnapshot) ? (
          <dl className="grid gap-1 rounded-lg bg-muted p-3 text-sm sm:grid-cols-[auto_1fr]">
            {lesson.requestNote ? (
              <>
                <dt className="font-medium">{t('lessons.note')}</dt>
                <dd className="whitespace-pre-line" data-testid="lesson-note">
                  {lesson.requestNote}
                </dd>
              </>
            ) : null}
            {lesson.learningSnapshot ? (
              <>
                <dt className="font-medium">{t('lessons.learning')}</dt>
                <dd>
                  {t('lessons.learningLine', {
                    language: names(lesson.learningSnapshot.language),
                    level: t(`learning.levels.${lesson.learningSnapshot.level}`),
                  })}
                  {lesson.learningSnapshot.goals ? ` · ${lesson.learningSnapshot.goals}` : ''}
                </dd>
              </>
            ) : null}
          </dl>
        ) : null}
        {viewer === 'student' && lesson.requestNote ? (
          <p className="text-sm text-muted-foreground">
            {t('lessons.yourNote')}: {lesson.requestNote}
          </p>
        ) : null}

        {proposal ? (
          <div className="rounded-lg border p-3 text-sm" data-testid="lesson-proposal">
            <p>
              {t(proposedByOther ? 'lessons.proposalFromOther' : 'lessons.proposalFromYou', {
                name: other,
                time: money.dateTime(proposal.startsAt),
              })}
            </p>
            <p className="text-muted-foreground">
              {t('lessons.proposalUntil', { time: money.dateTime(proposal.expiresAt) })}
            </p>
            {proposedByOther ? (
              <div className="mt-2 flex flex-wrap gap-2">
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(() => respond({ lessonId: id, accept: true }))}
                >
                  {t('lessons.acceptTime')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void run(() => respond({ lessonId: id, accept: false }))}
                >
                  {lesson.status === 'requested'
                    ? t('lessons.declineTimeCancels')
                    : t('lessons.declineTime')}
                </Button>
              </div>
            ) : null}
          </div>
        ) : null}

        {lesson.status === 'cancelled_by_student' || lesson.status === 'cancelled_by_teacher' ? (
          lesson.cancelReason ? (
            <p className="text-sm text-muted-foreground">
              {t('lessons.reason')}: {lesson.cancelReason}
            </p>
          ) : null
        ) : null}

        {error ? (
          <p className="text-sm text-destructive" role="alert" data-testid="lesson-error">
            {error}
          </p>
        ) : null}

        {mode === 'idle' ? (
          <div className="flex flex-wrap gap-2">
            {viewer === 'teacher' && lesson.status === 'requested' ? (
              <>
                <Button
                  size="sm"
                  disabled={busy}
                  onClick={() => void run(() => accept({ lessonId: id }))}
                  data-testid="accept"
                >
                  {t('lessons.accept')}
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  disabled={busy}
                  onClick={() => void run(() => decline({ lessonId: id }))}
                  data-testid="decline"
                >
                  {t('lessons.decline')}
                </Button>
              </>
            ) : null}
            {canMove && !proposal ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMode('propose')}
                data-testid="propose"
              >
                {t('lessons.proposeTime')}
              </Button>
            ) : null}
            {canCancel ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMode('cancel')}
                data-testid="cancel"
              >
                {lesson.status === 'requested' ? t('lessons.withdraw') : t('lessons.cancel')}
              </Button>
            ) : null}
          </div>
        ) : null}
        {__TEST_UI__ && (lesson.status === 'requested' || lesson.status === 'confirmed') ? (
          <div className="flex flex-wrap items-center gap-2">
            <Button
              size="sm"
              variant="outline"
              disabled={busy}
              onClick={() => void run(() => startNow({ lessonId: id }))}
              data-testid="start-now"
            >
              {t('lessons.startNow')}
            </Button>
            <span className="text-xs text-muted-foreground">{t('lessons.startNowHint')}</span>
          </div>
        ) : null}
        {canJoinRoom ? (
          <div>
            <Link
              to={viewer === 'teacher' ? '/studio/$lessonId' : '/lesson/$lessonId'}
              params={{ lessonId: lesson._id }}
              className={buttonVariants({ size: 'sm' })}
              data-testid="join-room"
            >
              {t('lessons.joinRoom')}
            </Link>
          </div>
        ) : null}
        {hasRecord ? (
          <div>
            <Link
              to={viewer === 'teacher' ? '/studio/$lessonId' : '/lesson/$lessonId'}
              params={{ lessonId: lesson._id }}
              className={buttonVariants({ size: 'sm', variant: 'outline' })}
              data-testid="open-record"
            >
              {t('lessons.openRecord')}
            </Link>
          </div>
        ) : null}
        <LessonCompletion lesson={lesson} viewer={viewer} />
        {studentCannotCancelYet && mode === 'idle' ? (
          <p className="text-xs text-muted-foreground">{t('lessons.cannotCancelSoon')}</p>
        ) : null}

        {mode === 'cancel' ? (
          <form
            className="flex flex-col gap-2"
            onSubmit={handleSubmit((values) =>
              run(() => cancel({ lessonId: id, reason: values.reason })),
            )}
          >
            <Field>
              <FieldLabel htmlFor={`reason-${lesson._id}`}>
                {t('lessons.reasonOptional')}
              </FieldLabel>
              <Input id={`reason-${lesson._id}`} {...register('reason')} />
            </Field>
            <p className="text-xs text-muted-foreground">
              {t(viewer === 'teacher' ? 'lessons.cancelTeacherInfo' : 'lessons.cancelStudentInfo')}
            </p>
            <div className="flex gap-2">
              <Button
                size="sm"
                type="submit"
                variant="destructive"
                disabled={busy}
                data-testid="confirm-cancel"
              >
                {t('lessons.confirmCancel')}
              </Button>
              <Button size="sm" type="button" variant="outline" onClick={() => setMode('idle')}>
                {t('lessons.keep')}
              </Button>
            </div>
          </form>
        ) : null}

        {mode === 'propose' ? (
          <div className="flex flex-col gap-3">
            <p className="text-sm">{t('lessons.proposeInfo')}</p>
            <SlotPicker
              teacherId={lesson.teacherId as Id<'users'>}
              durationMin={lesson.durationMin}
              selected={slot}
              onSelect={setSlot}
              idPrefix={`propose-${lesson._id}`}
            />
            <div className="flex gap-2">
              <Button
                size="sm"
                disabled={busy || slot === null}
                onClick={() => void run(() => propose({ lessonId: id, startsAt: slot! }))}
                data-testid="send-proposal"
              >
                {t('lessons.sendProposal')}
              </Button>
              <Button size="sm" variant="outline" onClick={() => setMode('idle')}>
                {t('lessons.keep')}
              </Button>
            </div>
          </div>
        ) : null}
        <div>
          <MessageButton
            userId={(viewer === 'student' ? lesson.teacherId : lesson.studentId) as Id<'users'>}
            area={viewer === 'student' ? 'app' : 'teach'}
          />
        </div>
      </CardContent>
    </Card>
  );
}

/** Splits lessons into what still needs attention, what is coming up, and the rest. */
export function groupLessons(lessons: LessonRow[], viewer: Viewer, now: number) {
  const needsAnswer = (l: LessonRow) =>
    l.status === 'requested' &&
    (viewer === 'teacher' || (l.proposal !== undefined && l.proposal.by === 'teacher'));
  const requests = lessons.filter((l) => l.status === 'requested');
  const answerNeeded = requests.filter(needsAnswer);
  const waiting = requests.filter((l) => !needsAnswer(l));
  const upcoming = lessons
    .filter((l) => l.status === 'confirmed' && l.endsAt > now)
    .sort((a, b) => a.startsAt - b.startsAt);
  const past = lessons.filter((l) => !requests.includes(l) && !upcoming.includes(l));
  return { answerNeeded, waiting, upcoming, past };
}
