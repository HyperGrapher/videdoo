import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { ChevronDownIcon, ChevronUpIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { cn } from '@videdoo/ui/lib/utils';
import {
  AdminTable,
  DensityToggle,
  SortableTh,
  TableSearch,
  matchesQuery,
  useTableSort,
} from '~/components/admin-table';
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
  const money = useMoney();
  const { status } = Route.useSearch();
  const issues = useQuery(api.issues.adminList, { status });
  const [query, setQuery] = useState('');
  // Needs-a-decision rows open on their form; the rest open on demand.
  const [toggled, setToggled] = useState<Set<string>>(new Set());
  const shown = (issues ?? []).filter((issue) =>
    matchesQuery(query, issue.teacherName, issue.studentName),
  );
  const { sorted, sort, toggle } = useTableSort(shown, {
    people: (issue) => `${issue.teacherName} ${issue.studentName}`,
    when: (issue) => issue.lesson.startsAt,
    reason: (issue) => t(`issues.reasons.${issue.reason}`),
  });
  const isOpen = (issue: AdminIssue) =>
    issue.status === 'escalated' ? !toggled.has(issue.id) : toggled.has(issue.id);
  const flip = (id: string) =>
    setToggled((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });

  return (
    <>
      <PageHeader
        title={t('adminIssues.title')}
        subtitle={
          issues && issues.length > 0 ? t('adminIssues.count', { count: issues.length }) : undefined
        }
        actions={<DensityToggle />}
      />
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
        <>
          <TableSearch value={query} onChange={setQuery} label={t('adminIssues.search')} />
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('adminIssues.noMatch')}</p>
          ) : (
            <AdminTable caption={t('adminIssues.title')} data-testid="admin-issues">
              <thead>
                <tr>
                  <SortableTh column="people" sort={sort} onToggle={toggle}>
                    {t('adminIssues.columns.people')}
                  </SortableTh>
                  <SortableTh column="when" sort={sort} onToggle={toggle}>
                    {t('adminIssues.columns.lesson')}
                  </SortableTh>
                  <SortableTh column="reason" sort={sort} onToggle={toggle}>
                    {t('adminIssues.columns.reason')}
                  </SortableTh>
                  <th scope="col">{t('adminIssues.columns.status')}</th>
                  <th scope="col" className="text-right">
                    {t('adminIssues.columns.details')}
                  </th>
                </tr>
              </thead>
              {sorted.map((issue) => {
                const open = isOpen(issue);
                return (
                  <tbody key={issue.id} className="border-b last:border-0">
                    <tr data-testid="admin-issue" data-status={issue.status} className="!border-0">
                      <td className="font-medium">
                        {t('adminIssues.between', {
                          teacher: issue.teacherName,
                          student: issue.studentName,
                        })}
                      </td>
                      <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                        {money.dateTime(issue.lesson.startsAt)}
                        <span className="block text-caption">
                          {t('booking.minutes', { count: issue.lesson.durationMin })} ·{' '}
                          {money.credits(issue.lesson.priceCents)}
                        </span>
                      </td>
                      <td>{t(`issues.reasons.${issue.reason}`)}</td>
                      <td>
                        <Badge variant={issue.status === 'escalated' ? 'default' : 'secondary'}>
                          {t(`issues.status.${issue.status}`)}
                        </Badge>
                        {issue.resolution ? (
                          <span
                            className="mt-1 block text-caption text-muted-foreground"
                            data-testid="admin-issue-resolution"
                          >
                            {t('issues.resolvedWith', {
                              proposal: t(`issues.proposals.${issue.resolution.proposal}`),
                              by: t(`issues.by.${issue.resolution.by}`),
                            })}
                          </span>
                        ) : null}
                      </td>
                      <td className="text-right">
                        <Button
                          variant="ghost"
                          size="sm"
                          aria-expanded={open}
                          aria-controls={`issue-${issue.id}`}
                          onClick={() => flip(issue.id)}
                        >
                          {open ? <ChevronUpIcon aria-hidden /> : <ChevronDownIcon aria-hidden />}
                          {t(open ? 'adminIssues.hideDetails' : 'adminIssues.showDetails')}
                          <span className="sr-only">
                            {' '}
                            —{' '}
                            {t('adminIssues.between', {
                              teacher: issue.teacherName,
                              student: issue.studentName,
                            })}
                          </span>
                        </Button>
                      </td>
                    </tr>
                    <tr id={`issue-${issue.id}`} hidden={!open} className="bg-muted/30">
                      <td colSpan={5} className="!py-3">
                        {open ? <IssueDetail issue={issue} /> : null}
                      </td>
                    </tr>
                  </tbody>
                );
              })}
            </AdminTable>
          )}
        </>
      )}
    </>
  );
}

type AdminIssue = NonNullable<ReturnType<typeof useQuery<typeof api.issues.adminList>>>[number];

const minutes = (ms: number) => Math.round(ms / 60_000);

function IssueDetail({ issue }: { issue: AdminIssue }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const decide = useMutation(api.issues.decide);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  return (
    <div className="flex flex-col gap-3">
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
    </div>
  );
}
