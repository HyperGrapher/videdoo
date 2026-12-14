import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_COMPLETION_POLICY, absenceReportableFrom } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { IssueForm, type IssueFormValues } from '~/components/issue-form';
import { StarRating } from '~/components/star-rating';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';
import { useNow } from '~/lib/use-now';
import type { StudentLesson as LessonRow } from '~/lib/student-lessons';

type Viewer = 'student' | 'teacher';

/**
 * What happens to a lesson after it starts (M13): reporting that the other side did not come,
 * confirming and rating it, reporting a problem, and answering one.
 */
export function LessonCompletion({
  lesson,
  viewer,
  only,
}: {
  lesson: LessonRow;
  viewer: Viewer;
  /**
   * `absence`: only the "did not come" report (the student's lesson rows); `after`: everything
   * but that (the student's lesson page). Default: all (the teacher's lesson cards).
   */
  only?: 'absence' | 'after';
}) {
  const { t } = useTranslation('common');
  const now = useNow();
  const [error, setError] = useState<string | null>(null);
  const run = async (action: () => Promise<unknown>) => {
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      const code = errorCode(e) ?? 'UNKNOWN';
      setError(t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
      return false;
    }
  };
  const id = lesson._id as Id<'lessons'>;
  const waitsForAbsence =
    only !== 'after' &&
    (lesson.status === 'confirmed' || lesson.status === 'live') &&
    now >= absenceReportableFrom(lesson.startsAt, DEFAULT_COMPLETION_POLICY) &&
    now < lesson.endsAt + 60 * 60_000;

  if (only === 'absence') {
    return waitsForAbsence ? (
      <>
        <AbsenceButton lessonId={id} viewer={viewer} run={run} />
        {error ? (
          <p className="text-sm text-destructive" role="alert" data-testid="completion-error">
            {error}
          </p>
        ) : null}
      </>
    ) : null;
  }
  return (
    <>
      {waitsForAbsence ? <AbsenceButton lessonId={id} viewer={viewer} run={run} /> : null}
      {lesson.status === 'awaiting_confirmation' ? (
        <AwaitingConfirmation lesson={lesson} viewer={viewer} run={run} />
      ) : null}
      {lesson.status === 'in_issue' ? (
        <IssuePanel lesson={lesson} viewer={viewer} run={run} />
      ) : null}
      {viewer === 'student' && (lesson.status === 'completed' || lesson.status === 'resolved') ? (
        <RateAfterwards lessonId={id} run={run} />
      ) : null}
      {lesson.status === 'resolved' ? <ResolvedNote lessonId={id} /> : null}
      {error ? (
        <p className="text-sm text-destructive" role="alert" data-testid="completion-error">
          {error}
        </p>
      ) : null}
    </>
  );
}

type Run = (action: () => Promise<unknown>) => Promise<boolean>;

function AbsenceButton({
  lessonId,
  viewer,
  run,
}: {
  lessonId: Id<'lessons'>;
  viewer: Viewer;
  run: Run;
}) {
  const { t } = useTranslation('common');
  const report = useMutation(api.lessons.reportAbsence);
  return (
    <div className="flex flex-col gap-1">
      <div>
        <Button
          size="sm"
          variant="outline"
          onClick={() => void run(() => report({ lessonId }))}
          data-testid="report-absence"
        >
          {t(viewer === 'teacher' ? 'completion.studentAbsent' : 'completion.teacherAbsent')}
        </Button>
      </div>
      <p className="text-xs text-muted-foreground">
        {t(viewer === 'teacher' ? 'completion.studentAbsentHint' : 'completion.teacherAbsentHint')}
      </p>
    </div>
  );
}

function AwaitingConfirmation({
  lesson,
  viewer,
  run,
}: {
  lesson: LessonRow;
  viewer: Viewer;
  run: Run;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const confirm = useMutation(api.lessons.confirm);
  const [stars, setStars] = useState<number | null>(null);
  const [reporting, setReporting] = useState(false);
  const id = lesson._id as Id<'lessons'>;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3" data-testid="confirm-panel">
      <p className="text-sm">
        {t(viewer === 'student' ? 'completion.confirmPrompt' : 'completion.teacherWaiting', {
          time: lesson.autoConfirmAt ? money.dateTime(lesson.autoConfirmAt) : '',
        })}
      </p>
      {viewer === 'student' ? (
        <>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t('ratings.privateTitle')}</span>
            <StarRating value={stars} onChange={setStars} label={t('ratings.rateLesson')} />
            <span className="text-xs text-muted-foreground">{t('ratings.privateHint')}</span>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              size="sm"
              onClick={() =>
                void run(() => confirm({ lessonId: id, ...(stars === null ? {} : { stars }) }))
              }
              data-testid="confirm-lesson"
            >
              {t('completion.confirm')}
            </Button>
            {!reporting ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setReporting(true)}
                data-testid="report-problem"
              >
                {t('issues.report')}
              </Button>
            ) : null}
          </div>
        </>
      ) : !reporting ? (
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setReporting(true)}
            data-testid="report-problem"
          >
            {t('issues.report')}
          </Button>
        </div>
      ) : null}
      {reporting ? (
        <OpenIssue lesson={lesson} run={run} onClose={() => setReporting(false)} />
      ) : null}
    </div>
  );
}

function OpenIssue({ lesson, run, onClose }: { lesson: LessonRow; run: Run; onClose: () => void }) {
  const { t } = useTranslation('common');
  const open = useMutation(api.issues.open);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-2 border-t pt-3">
      <h4 className="text-sm font-medium">{t('issues.report')}</h4>
      <p className="text-xs text-muted-foreground">{t('issues.reportInfo')}</p>
      <IssueForm
        mode="open"
        teacherId={lesson.teacherId as Id<'users'>}
        durationMin={lesson.durationMin}
        idPrefix={`open-${lesson._id}`}
        busy={busy}
        onCancel={onClose}
        onSubmit={async (values: IssueFormValues) => {
          setBusy(true);
          await run(() =>
            open({
              lessonId: lesson._id as Id<'lessons'>,
              reason: values.reason,
              proposal: values.proposal,
              ...(values.partialPct === undefined ? {} : { partialPct: values.partialPct }),
              ...(values.rescheduleStartsAt === undefined
                ? {}
                : { rescheduleStartsAt: values.rescheduleStartsAt }),
              note: values.note,
            }),
          );
          setBusy(false);
        }}
      />
    </div>
  );
}

function ProposalText({
  proposal,
  partialPct,
  rescheduleStartsAt,
}: {
  proposal: string;
  partialPct: number | null;
  rescheduleStartsAt: number | null;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  return (
    <>
      {t(`issues.proposals.${proposal}`)}
      {proposal === 'partial_refund' && partialPct !== null ? ` (${partialPct}%)` : ''}
      {proposal === 'reschedule' && rescheduleStartsAt !== null
        ? ` (${money.dateTime(rescheduleStartsAt)})`
        : ''}
    </>
  );
}

function IssuePanel({ lesson, viewer, run }: { lesson: LessonRow; viewer: Viewer; run: Run }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const id = lesson._id as Id<'lessons'>;
  const issue = useQuery(api.issues.forLesson, { lessonId: id });
  const respond = useMutation(api.issues.respond);
  const escalate = useMutation(api.issues.escalate);
  const [countering, setCountering] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!issue) return null;
  const mine = issue.proposedBy === viewer;
  return (
    <div className="flex flex-col gap-3 rounded-lg border p-3" data-testid="issue-panel">
      <h4 className="text-sm font-medium">
        {t(`issues.status.${issue.status}`)} · {t(`issues.reasons.${issue.reason}`)}
      </h4>
      <p className="text-sm" data-testid="issue-proposal">
        {t(mine ? 'issues.yourProposal' : 'issues.theirProposal')}:{' '}
        <ProposalText
          proposal={issue.proposal}
          partialPct={issue.partialPct}
          rescheduleStartsAt={issue.rescheduleStartsAt}
        />
      </p>
      {issue.note ? <p className="text-sm text-muted-foreground">{issue.note}</p> : null}
      {issue.history.length > 0 ? (
        <ul className="text-xs text-muted-foreground">
          {issue.history.map((entry) => (
            <li key={`${entry.at}-${entry.by}`}>
              {t('issues.earlier', {
                who: t(`issues.sides.${entry.by}`),
                proposal: t(`issues.proposals.${entry.proposal}`),
              })}
            </li>
          ))}
        </ul>
      ) : null}
      {issue.status === 'escalated' ? (
        <p className="text-sm">{t('issues.withAdmin')}</p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {t('issues.respondBy', { time: money.dateTime(issue.respondBy) })}
        </p>
      )}
      {issue.canRespond && !countering ? (
        <div className="flex flex-wrap gap-2">
          <Button
            size="sm"
            onClick={() =>
              void run(() => respond({ issueId: issue.id as Id<'issues'>, action: 'accept' }))
            }
            data-testid="issue-accept"
          >
            {t('issues.accept')}
          </Button>
          <Button
            size="sm"
            variant="outline"
            onClick={() => setCountering(true)}
            data-testid="issue-counter"
          >
            {t('issues.counter')}
          </Button>
        </div>
      ) : null}
      {issue.canEscalate ? (
        <div>
          <Button
            size="sm"
            variant="outline"
            onClick={() => void run(() => escalate({ issueId: issue.id as Id<'issues'> }))}
            data-testid="issue-escalate"
          >
            {t('issues.escalate')}
          </Button>
        </div>
      ) : null}
      {countering ? (
        <IssueForm
          mode="counter"
          teacherId={lesson.teacherId as Id<'users'>}
          durationMin={lesson.durationMin}
          idPrefix={`counter-${lesson._id}`}
          busy={busy}
          onCancel={() => setCountering(false)}
          onSubmit={async (values) => {
            setBusy(true);
            const done = await run(() =>
              respond({
                issueId: issue.id as Id<'issues'>,
                action: 'counter',
                proposal: values.proposal,
                ...(values.partialPct === undefined ? {} : { partialPct: values.partialPct }),
                ...(values.rescheduleStartsAt === undefined
                  ? {}
                  : { rescheduleStartsAt: values.rescheduleStartsAt }),
                note: values.note,
              }),
            );
            setBusy(false);
            if (done) setCountering(false);
          }}
        />
      ) : null}
    </div>
  );
}

function ResolvedNote({ lessonId }: { lessonId: Id<'lessons'> }) {
  const { t } = useTranslation('common');
  const issue = useQuery(api.issues.forLesson, { lessonId });
  if (!issue?.resolution) return null;
  return (
    <p className="text-sm text-muted-foreground" data-testid="issue-resolution">
      {t('issues.resolvedWith', {
        proposal: t(`issues.proposals.${issue.resolution.proposal}`),
        by: t(`issues.by.${issue.resolution.by}`),
      })}
    </p>
  );
}

/** A student can still rate a lesson that confirmed itself, and change the rating later. */
function RateAfterwards({ lessonId, run }: { lessonId: Id<'lessons'>; run: Run }) {
  const { t } = useTranslation('common');
  const current = useQuery(api.reviews.myRating, { lessonId });
  const rate = useMutation(api.reviews.rateLesson);
  if (current === undefined) return null;
  return (
    <div className="flex flex-col gap-1" data-testid="rate-afterwards">
      <span className="text-sm font-medium">{t('ratings.yourRating')}</span>
      <StarRating
        value={current}
        onChange={(stars) => void run(() => rate({ lessonId, stars }))}
        label={t('ratings.rateLesson')}
      />
    </div>
  );
}
