import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { cn } from '@videdoo/ui/lib/utils';
import { PageHeader } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

const TABS = ['users', 'reports'] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute('/admin/users')({
  staticData: { layout: 'wide' },
  validateSearch: (search: Record<string, unknown>): { tab: Tab; q?: string } => ({
    tab: TABS.find((tab) => tab === search['tab']) ?? 'users',
    q: typeof search['q'] === 'string' && search['q'] ? search['q'] : undefined,
  }),
  component: AdminUsers,
});

function AdminUsers() {
  const { t } = useTranslation('common');
  const { tab } = Route.useSearch();
  return (
    <>
      <PageHeader title={t('adminUsers.title')} subtitle={t('adminUsers.intro')} />
      <nav aria-label={t('adminUsers.title')} className="flex gap-2">
        {TABS.map((item) => (
          <RouterLink
            key={item}
            href={`/admin/users?tab=${item}`}
            aria-current={item === tab ? 'page' : undefined}
            className={cn(buttonVariants({ variant: item === tab ? 'default' : 'outline' }))}
          >
            {t(`adminUsers.tabs.${item}`)}
          </RouterLink>
        ))}
      </nav>
      {tab === 'users' ? <UsersTab /> : <ReportsTab />}
    </>
  );
}

function useAction() {
  const { t } = useTranslation('common');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
      return true;
    } catch (e) {
      const code = errorCode(e) ?? 'UNKNOWN';
      setError(t(`adminUsers.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
      return false;
    } finally {
      setBusy(false);
    }
  };
  return { error, busy, run };
}

function UsersTab() {
  const { t } = useTranslation('common');
  const { q } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [text, setText] = useState(q ?? '');
  const users = useQuery(api.adminUsers.search, q ? { text: q } : {});
  return (
    <>
      <form
        className="flex max-w-xl items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void navigate({ search: { tab: 'users', q: text.trim() || undefined } });
        }}
      >
        <Field className="flex-1">
          <FieldLabel htmlFor="user-search">{t('adminUsers.search')}</FieldLabel>
          <Input id="user-search" value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        <Button type="submit">{t('adminLedger.searchButton')}</Button>
      </form>
      {users === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : users.length === 0 ? (
        <p data-testid="users-empty">{t('adminUsers.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="admin-users">
          {users.map((user) => (
            <li key={user.id}>
              <UserCard user={user} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type AdminUser = NonNullable<ReturnType<typeof useQuery<typeof api.adminUsers.search>>>[number];

function UserCard({ user }: { user: AdminUser }) {
  const { t } = useTranslation('common');
  const setSuspended = useMutation(api.adminUsers.setSuspended);
  const setVisible = useMutation(api.adminUsers.setTeacherVisible);
  const [mode, setMode] = useState<'idle' | 'suspend' | 'hide'>('idle');
  const [reason, setReason] = useState('');
  const { error, busy, run } = useAction();
  const id = user.id as Id<'users'>;
  const suspended = user.status === 'suspended';
  const isAdmin = user.roles.includes('admin');
  const hidden = user.teacher ? !user.teacher.visible : false;

  return (
    <Card data-testid="admin-user" data-status={user.status}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-start justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="font-medium">{user.displayName}</h2>
            <p className="text-sm text-muted-foreground">{user.email}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            {user.roles.map((role) => (
              <Badge key={role} variant="secondary">
                {t(`adminUsers.roles.${role}`, { defaultValue: role })}
              </Badge>
            ))}
            {suspended ? <Badge variant="destructive">{t('adminUsers.suspended')}</Badge> : null}
            {hidden ? <Badge variant="outline">{t('adminUsers.hidden')}</Badge> : null}
            {user.teacher?.hiddenByReliability ? (
              <Badge variant="outline">{t('adminUsers.hiddenByReliability')}</Badge>
            ) : null}
          </div>
        </div>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {mode === 'idle' ? (
          <div className="flex flex-wrap gap-2">
            {!isAdmin ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMode('suspend')}
                data-testid="suspend-open"
              >
                {t(suspended ? 'adminUsers.unsuspend' : 'adminUsers.suspend')}
              </Button>
            ) : null}
            {user.teacher ? (
              <Button
                size="sm"
                variant="outline"
                onClick={() => setMode('hide')}
                data-testid="hide-open"
              >
                {t(hidden ? 'adminUsers.showTeacher' : 'adminUsers.hideTeacher')}
              </Button>
            ) : null}
          </div>
        ) : (
          <form
            className="flex max-w-md flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                if (mode === 'suspend')
                  await setSuspended({ userId: id, suspended: !suspended, reason });
                else await setVisible({ userId: id, visible: hidden, reason });
              }).then((ok) => {
                if (ok) {
                  setMode('idle');
                  setReason('');
                }
              });
            }}
          >
            <Field>
              <FieldLabel htmlFor={`user-${user.id}-reason`}>{t('adminUsers.reason')}</FieldLabel>
              <Input
                id={`user-${user.id}-reason`}
                value={reason}
                maxLength={300}
                required
                onChange={(event) => setReason(event.target.value)}
              />
            </Field>
            <div className="flex gap-2">
              <Button size="sm" type="submit" disabled={busy} data-testid="user-confirm">
                {t('adminUsers.confirm')}
              </Button>
              <Button size="sm" type="button" variant="outline" onClick={() => setMode('idle')}>
                {t('adminUsers.cancel')}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

function ReportsTab() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const reports = useQuery(api.adminUsers.reports, {});
  const resolve = useMutation(api.adminUsers.resolveReport);
  const { error, busy, run } = useAction();
  return (
    <>
      <p className="text-sm text-muted-foreground">
        {t('adminUsers.reportsIntro')}{' '}
        <RouterLink href="/admin/reviews" className="underline">
          {t('nav.reviews')}
        </RouterLink>
      </p>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
      {reports === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : reports.length === 0 ? (
        <p data-testid="reports-empty">{t('adminUsers.noReports')}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="admin-reports">
          {reports.map((report) => (
            <li key={report.id}>
              <Card data-testid="admin-report" data-status={report.status}>
                <CardContent className="flex flex-col gap-2 text-sm">
                  <p className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">
                      {t('adminUsers.reportLine', {
                        reporter: report.reporterName,
                        target: report.targetName,
                      })}
                    </span>
                    <span className="text-muted-foreground">
                      {money.dateTime(report.createdAt)}
                    </span>
                  </p>
                  <p className="text-muted-foreground">
                    {t(`adminUsers.contexts.${report.context}`, { defaultValue: report.context })}
                  </p>
                  {report.note ? <p>{report.note}</p> : null}
                  {report.text ? (
                    <blockquote className="border-l-2 pl-3 text-muted-foreground">
                      {report.text}
                    </blockquote>
                  ) : null}
                  {report.status === 'open' ? (
                    <div className="flex gap-2">
                      <Button
                        size="sm"
                        disabled={busy}
                        onClick={() =>
                          void run(() => resolve({ reportId: report.id, status: 'actioned' }))
                        }
                        data-testid="report-actioned"
                      >
                        {t('adminUsers.actioned')}
                      </Button>
                      <Button
                        size="sm"
                        variant="outline"
                        disabled={busy}
                        onClick={() =>
                          void run(() => resolve({ reportId: report.id, status: 'dismissed' }))
                        }
                        data-testid="report-dismissed"
                      >
                        {t('adminUsers.dismissed')}
                      </Button>
                    </div>
                  ) : (
                    <Badge variant="secondary">
                      {t(`adminUsers.reportStatus.${report.status}`)}
                    </Badge>
                  )}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
