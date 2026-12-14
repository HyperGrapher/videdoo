import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { CopyIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { type ApplicationStatus } from '@videdoo/shared';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { DropdownMenuItem } from '@videdoo/ui/components/ui/dropdown-menu';
import { cn } from '@videdoo/ui/lib/utils';
import { PageHeader } from '@videdoo/ui/patterns';
import {
  AdminTable,
  DensityToggle,
  RowActionsMenu,
  SortableTh,
  TableSearch,
  matchesQuery,
  useTableSort,
} from '~/components/admin-table';
import { RouterLink } from '~/components/router-link';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

const TABS = ['submitted', 'approved', 'rejected'] as const satisfies readonly ApplicationStatus[];
type Tab = (typeof TABS)[number];

export const Route = createFileRoute('/admin/applications/')({
  staticData: { layout: 'wide' },
  validateSearch: (search: Record<string, unknown>): { status: Tab } => ({
    status: TABS.find((tab) => tab === search['status']) ?? 'submitted',
  }),
  component: Applications,
});

function Applications() {
  const { t } = useTranslation('common');
  const { status } = Route.useSearch();
  const rows = useQuery(api.adminApplications.list, { status });
  const names = useLanguageNames();
  const money = useMoney();
  const [query, setQuery] = useState('');
  const shown = (rows ?? []).filter((row) =>
    matchesQuery(query, row.displayName, row.email, row.headline),
  );
  const { sorted, sort, toggle } = useTableSort(
    shown,
    {
      applicant: (row) => row.displayName,
      type: (row) => row.type ?? '',
      submitted: (row) => row.submittedAt ?? 0,
    },
    { column: 'submitted', direction: status === 'submitted' ? 'asc' : 'desc' },
  );

  return (
    <>
      <PageHeader title={t('adminApps.title')} actions={<DensityToggle />} />
      <nav aria-label={t('adminApps.title')} className="flex gap-2">
        {TABS.map((tab) => (
          <RouterLink
            key={tab}
            href={`/admin/applications?status=${tab}`}
            aria-current={tab === status ? 'page' : undefined}
            className={cn(buttonVariants({ variant: tab === status ? 'default' : 'outline' }))}
          >
            {t(`adminApps.tabs.${tab}`)}
          </RouterLink>
        ))}
      </nav>
      {rows === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : rows.length === 0 ? (
        <p data-testid="applications-empty">{t('adminApps.empty')}</p>
      ) : (
        <>
          <TableSearch value={query} onChange={setQuery} label={t('adminApps.search')} />
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('adminApps.noMatch')}</p>
          ) : (
            <AdminTable caption={t('adminApps.title')} data-testid="applications-list">
              <thead>
                <tr>
                  <SortableTh column="applicant" sort={sort} onToggle={toggle}>
                    {t('adminApps.columns.applicant')}
                  </SortableTh>
                  <SortableTh column="type" sort={sort} onToggle={toggle}>
                    {t('adminApps.columns.type')}
                  </SortableTh>
                  <th scope="col">{t('adminApps.columns.teaches')}</th>
                  <SortableTh column="submitted" sort={sort} onToggle={toggle}>
                    {t('adminApps.columns.submitted')}
                  </SortableTh>
                  <th scope="col" className="text-right">
                    {t('adminApps.columns.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((row) => (
                  <tr key={row._id} data-testid="application-row">
                    <td>
                      <span className="block font-medium">{row.displayName}</span>
                      <span className="block text-caption text-muted-foreground">{row.email}</span>
                      {row.headline ? (
                        <span className="mt-0.5 block max-w-md truncate text-caption">
                          {row.headline}
                        </span>
                      ) : null}
                    </td>
                    <td>{row.type ? t(`teachers.types.${row.type}`) : ''}</td>
                    <td>{row.teachingLanguages.map((l) => names(l.code)).join(', ')}</td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                      {row.submittedAt ? money.dateTime(row.submittedAt) : ''}
                    </td>
                    {/* oxlint-disable-next-line jsx-a11y/control-has-associated-label -- a table cell, not a control; the menu button inside has its own aria-label */}
                    <td className="text-right">
                      <div className="flex items-center justify-end gap-1">
                        <RouterLink
                          href={`/admin/applications/${row._id}`}
                          className={buttonVariants({ variant: 'outline', size: 'sm' })}
                        >
                          {t('adminApps.open')}
                          <span className="sr-only"> — {row.displayName}</span>
                        </RouterLink>
                        <RowActionsMenu
                          label={t('adminApps.actionsFor', { name: row.displayName })}
                        >
                          <DropdownMenuItem
                            onClick={() => void navigator.clipboard?.writeText(row.email)}
                          >
                            <CopyIcon aria-hidden="true" />
                            {t('adminApps.copyEmail')}
                          </DropdownMenuItem>
                        </RowActionsMenu>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdminTable>
          )}
        </>
      )}
    </>
  );
}
