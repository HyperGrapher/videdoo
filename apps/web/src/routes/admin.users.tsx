import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { DropdownMenuItem } from '@videdoo/ui/components/ui/dropdown-menu';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { cn } from '@videdoo/ui/lib/utils';
import { PageHeader, ConfirmDialog } from '@videdoo/ui/patterns';
import {
  AdminTable,
  DensityToggle,
  RowActionsMenu,
  SortableTh,
  useTableSort,
} from '~/components/admin-table';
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
        <UsersTable users={users} />
      )}
    </>
  );
}

type AdminUser = NonNullable<ReturnType<typeof useQuery<typeof api.adminUsers.search>>>[number];

/** The found users: sortable columns, and suspend or hide in each row's menu. */
function UsersTable({ users }: { users: AdminUser[] }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { sorted, sort, toggle } = useTableSort(users, {
    name: (user) => user.displayName,
    email: (user) => user.email,
    status: (user) => user.status,
    joined: (user) => user.createdAt,
  });
  const [action, setAction] = useState<{ user: AdminUser; mode: 'suspend' | 'hide' } | null>(null);
  return (
    <>
      <div className="flex justify-end">
        <DensityToggle />
      </div>
      <AdminTable caption={t('adminUsers.title')} data-testid="admin-users">
        <thead>
          <tr>
            <SortableTh column="name" sort={sort} onToggle={toggle}>
              {t('adminUsers.columns.name')}
            </SortableTh>
            <SortableTh column="email" sort={sort} onToggle={toggle}>
              {t('adminUsers.columns.email')}
            </SortableTh>
            <th scope="col">{t('adminUsers.columns.roles')}</th>
            <SortableTh column="status" sort={sort} onToggle={toggle}>
              {t('adminUsers.columns.status')}
            </SortableTh>
            <SortableTh column="joined" sort={sort} onToggle={toggle}>
              {t('adminUsers.columns.joined')}
            </SortableTh>
            <th scope="col" className="text-right">
              {t('adminUsers.columns.actions')}
            </th>
          </tr>
        </thead>
        <tbody>
          {sorted.map((user) => {
            const suspended = user.status === 'suspended';
            const hidden = user.teacher ? !user.teacher.visible : false;
            const isAdmin = user.roles.includes('admin');
            return (
              <tr key={user.id} data-testid="admin-user" data-status={user.status}>
                <td className="font-medium">{user.displayName}</td>
                <td className="text-muted-foreground">{user.email}</td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    {user.roles.map((role) => (
                      <Badge key={role} variant="secondary">
                        {t(`adminUsers.roles.${role}`, { defaultValue: role })}
                      </Badge>
                    ))}
                  </span>
                </td>
                <td>
                  <span className="flex flex-wrap gap-1">
                    <Badge variant={suspended ? 'destructive' : 'outline'}>
                      {t(suspended ? 'adminUsers.suspended' : 'adminUsers.active')}
                    </Badge>
                    {hidden ? <Badge variant="outline">{t('adminUsers.hidden')}</Badge> : null}
                    {user.teacher?.hiddenByReliability ? (
                      <Badge variant="outline">{t('adminUsers.hiddenByReliability')}</Badge>
                    ) : null}
                  </span>
                </td>
                <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                  {money.dateTime(user.createdAt)}
                </td>
                {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- a table cell, not a control; the menu button inside has its own aria-label */}
                <td className="text-right">
                  {!isAdmin || user.teacher ? (
                    <RowActionsMenu label={t('adminUsers.actionsFor', { name: user.displayName })}>
                      {!isAdmin ? (
                        <DropdownMenuItem
                          onClick={() => setAction({ user, mode: 'suspend' })}
                          data-testid="suspend-open"
                        >
                          {t(suspended ? 'adminUsers.unsuspend' : 'adminUsers.suspend')}
                        </DropdownMenuItem>
                      ) : null}
                      {user.teacher ? (
                        <DropdownMenuItem
                          onClick={() => setAction({ user, mode: 'hide' })}
                          data-testid="hide-open"
                        >
                          {t(hidden ? 'adminUsers.showTeacher' : 'adminUsers.hideTeacher')}
                        </DropdownMenuItem>
                      ) : null}
                    </RowActionsMenu>
                  ) : null}
                </td>
              </tr>
            );
          })}
        </tbody>
      </AdminTable>
      {action ? (
        <UserActionDialog
          key={`${action.user.id}-${action.mode}`}
          user={action.user}
          mode={action.mode}
          onClose={() => setAction(null)}
        />
      ) : null}
    </>
  );
}

/** Suspend, unsuspend, hide or show: a reason is required and goes to the audit log. */
function UserActionDialog({
  user,
  mode,
  onClose,
}: {
  user: AdminUser;
  mode: 'suspend' | 'hide';
  onClose: () => void;
}) {
  const { t } = useTranslation('common');
  const setSuspended = useMutation(api.adminUsers.setSuspended);
  const setVisible = useMutation(api.adminUsers.setTeacherVisible);
  const [reason, setReason] = useState('');
  const [error, setError] = useState<string | null>(null);
  const id = user.id as Id<'users'>;
  const suspended = user.status === 'suspended';
  const hidden = user.teacher ? !user.teacher.visible : false;
  const label =
    mode === 'suspend'
      ? t(suspended ? 'adminUsers.unsuspend' : 'adminUsers.suspend')
      : t(hidden ? 'adminUsers.showTeacher' : 'adminUsers.hideTeacher');
  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t('adminUsers.dialogTitle', { action: label, name: user.displayName })}
      description={t('adminUsers.dialogBody')}
      confirmLabel={t('adminUsers.confirm')}
      cancelLabel={t('adminUsers.cancel')}
      tone={mode === 'suspend' && !suspended ? 'destructive' : 'brand'}
      confirmTestId="user-confirm"
      onConfirm={async () => {
        setError(null);
        try {
          if (reason.trim() === '') {
            throw Object.assign(new Error('reason'), { data: { code: 'REASON_REQUIRED' } });
          }
          if (mode === 'suspend') await setSuspended({ userId: id, suspended: !suspended, reason });
          else await setVisible({ userId: id, visible: hidden, reason });
        } catch (failure) {
          const code = errorCode(failure) ?? 'UNKNOWN';
          setError(t(`adminUsers.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
          throw failure;
        }
      }}
    >
      <Field>
        <FieldLabel htmlFor={`user-${user.id}-reason`}>{t('adminUsers.reason')}</FieldLabel>
        <Input
          id={`user-${user.id}-reason`}
          value={reason}
          maxLength={300}
          onChange={(event) => setReason(event.target.value)}
        />
      </Field>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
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
