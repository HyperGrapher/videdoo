import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';
import { IssueForm } from '~/components/issue-form';
import { PageHeader } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

const TABS = ['escalated', 'open', 'resolved'] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute('/admin/issues')({
  staticData: { layout: 'wide' },
  validateSearch: (search: Record<string, unknown>): { status: Tab } => ({
    status: TABS.find((tab) => tab === search['status']) ?? 'escalated',
  }),
  component: AdminIssues,
});

function AdminIssues() {
  const { t } = useTranslation('common');
  const { status } = Route.useSearch();
  const issues = useQuery(api.issues.adminList, { status });
  return (
    <>
      <PageHeader title={t('adminIssues.title')} />
      <nav aria-label={t('adminIssues.title')} className="flex gap-2">
        {TABS.map((tab) => (
          <RouterLink
            key={tab}
            href={`/admin/issues?status=${tab}`}
            aria-current={tab === status ? 'page' : undefined}
            className={cn(buttonVariants({ variant: tab === status ? 'default' : 'outline' }))}
          >
            {t(`adminIssues.tabs.${tab}`)}
          </RouterLink>
        ))}
      </nav>
      {issues === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : issues.length === 0 ? (
        <p data-testid="issues-empty">{t('adminIssues.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="admin-issues">
          {issues.map((issue) => (
            <li key={issue.id}>
              <IssueCard issue={issue} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type AdminIssue = NonNullable<ReturnType<typeof useQuery<typeof api.issues.adminList>>>[number];

const minutes = (ms: number) => Math.round(ms / 60_000);

function IssueCard({ issue }: { issue: AdminIssue }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const decide = useMutation(api.issues.decide);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <Card data-testid="admin-issue" data-status={issue.status}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-medium">
            {t('adminIssues.between', { teacher: issue.teacherName, student: issue.studentName })}
          </h2>
          <Badge variant="secondary">{t(`issues.status.${issue.status}`)}</Badge>
        </div>
        <p className="text-sm text-muted-foreground">
          {money.dateTime(issue.lesson.startsAt)} ·{' '}
          {t('booking.minutes', { count: issue.lesson.durationMin })} ·{' '}
          {money.credits(issue.lesson.priceCents)}
        </p>
        <dl className="grid gap-1 text-sm sm:grid-cols-[auto_1fr]">
          <dt className="font-medium">{t('adminIssues.openedBy')}</dt>
          <dd>{t(`issues.sides.${issue.openedBy}`)}</dd>
          <dt className="font-medium">{t('issues.reason')}</dt>
          <dd>{t(`issues.reasons.${issue.reason}`)}</dd>
          <dt className="font-medium">{t('adminIssues.currentProposal')}</dt>
          <dd data-testid="admin-issue-proposal">
            {t(`issues.proposals.${issue.proposal}`)}
            {issue.proposal === 'partial_refund' && issue.partialPct !== null
              ? ` (${issue.partialPct}%)`
              : ''}{' '}
            · {t(`issues.sides.${issue.proposedBy}`)}
          </dd>
          {issue.note ? (
            <>
              <dt className="font-medium">{t('issues.note')}</dt>
              <dd>{issue.note}</dd>
            </>
          ) : null}
          <dt className="font-medium">{t('adminIssues.attendance')}</dt>
          <dd>
            {t('adminIssues.attendanceLine', {
              teacher: minutes(issue.attendance.teacherMs),
              student: minutes(issue.attendance.studentMs),
              both: minutes(issue.attendance.bothMs),
            })}
          </dd>
          <dt className="font-medium">{t('adminIssues.recording')}</dt>
          <dd>
            {issue.recording
              ? t(`adminIssues.recordingStatus.${issue.recording.status}`)
              : t('adminIssues.noRecording')}
            {' · '}
            {t('adminIssues.chatMessages', { count: issue.chatMessages })}
          </dd>
        </dl>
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
        {issue.resolution ? (
          <p className="text-sm" data-testid="admin-issue-resolution">
            {t('issues.resolvedWith', {
              proposal: t(`issues.proposals.${issue.resolution.proposal}`),
              by: t(`issues.by.${issue.resolution.by}`),
            })}
          </p>
        ) : null}
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {issue.status === 'escalated' ? (
          <div className="border-t pt-3">
            <h3 className="mb-2 text-sm font-medium">{t('adminIssues.decide')}</h3>
            <IssueForm
              mode="decide"
              teacherId={issue.teacherId}
              durationMin={issue.lesson.durationMin}
              idPrefix={`decide-${issue.id}`}
              busy={busy}
              onSubmit={async (values) => {
                setBusy(true);
                setError(null);
                try {
                  await decide({
                    issueId: issue.id as Id<'issues'>,
                    proposal: values.proposal,
                    ...(values.partialPct === undefined ? {} : { partialPct: values.partialPct }),
                    ...(values.rescheduleStartsAt === undefined
                      ? {}
                      : { rescheduleStartsAt: values.rescheduleStartsAt }),
                    note: values.note,
                  });
                } catch (e) {
                  const code = errorCode(e) ?? 'UNKNOWN';
                  setError(
                    t(`lessons.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }),
                  );
                } finally {
                  setBusy(false);
                }
              }}
            />
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
