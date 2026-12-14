import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { PageHeader } from '@videdoo/ui/patterns';
import { Input } from '@videdoo/ui/components/ui/input';
import { AdminTable, DensityToggle } from '~/components/admin-table';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/admin/audit')({
  component: AdminAudit,
  staticData: { layout: 'wide' },
});

function AdminAudit() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const [filter, setFilter] = useState('');
  const rows = useQuery(api.admin.audit, filter.trim() ? { action: filter.trim() } : {});
  return (
    <>
      <PageHeader title={t('adminAudit.title')} subtitle={t('adminAudit.intro')} />
      <div className="flex flex-wrap items-end justify-between gap-3">
        <Field className="max-w-sm">
          <FieldLabel htmlFor="audit-filter">{t('adminAudit.filter')}</FieldLabel>
          <Input
            id="audit-filter"
            value={filter}
            placeholder="payout"
            onChange={(event) => setFilter(event.target.value)}
          />
        </Field>
        <DensityToggle />
      </div>
      {rows === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : rows.length === 0 ? (
        <p data-testid="audit-empty">{t('adminAudit.empty')}</p>
      ) : (
        <AdminTable caption={t('adminAudit.title')} data-testid="audit-list">
          <thead>
            <tr>
              <th scope="col">{t('adminAudit.columns.when')}</th>
              <th scope="col">{t('adminAudit.columns.action')}</th>
              <th scope="col">{t('adminAudit.columns.actor')}</th>
              <th scope="col">{t('adminAudit.columns.target')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr key={row.id} data-testid="audit-row" data-action={row.action}>
                <td className="whitespace-nowrap text-muted-foreground">
                  {money.dateTime(row.createdAt)}
                </td>
                <td className="font-medium">{row.action}</td>
                <td>{row.actorName}</td>
                <td className="text-muted-foreground">
                  <span className="break-all">{row.target}</span>
                  {row.data ? (
                    <span className="mt-0.5 block text-xs break-all">
                      {JSON.stringify(row.data)}
                    </span>
                  ) : null}
                </td>
              </tr>
            ))}
          </tbody>
        </AdminTable>
      )}
    </>
  );
}
