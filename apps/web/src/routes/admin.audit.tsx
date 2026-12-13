import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/admin/audit')({ component: AdminAudit });

function AdminAudit() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const [filter, setFilter] = useState('');
  const rows = useQuery(api.admin.audit, filter.trim() ? { action: filter.trim() } : {});
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('adminAudit.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('adminAudit.intro')}</p>
      <Field className="max-w-sm">
        <FieldLabel htmlFor="audit-filter">{t('adminAudit.filter')}</FieldLabel>
        <Input
          id="audit-filter"
          value={filter}
          placeholder="payout"
          onChange={(event) => setFilter(event.target.value)}
        />
      </Field>
      {rows === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : rows.length === 0 ? (
        <p data-testid="audit-empty">{t('adminAudit.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-2" data-testid="audit-list">
          {rows.map((row) => (
            <li key={row.id}>
              <Card data-testid="audit-row" data-action={row.action}>
                <CardContent className="flex flex-col gap-1 text-sm">
                  <p className="flex flex-wrap justify-between gap-2">
                    <span className="font-medium">{row.action}</span>
                    <span className="text-muted-foreground">{money.dateTime(row.createdAt)}</span>
                  </p>
                  <p className="text-muted-foreground">
                    {row.actorName} · <span className="break-all">{row.target}</span>
                  </p>
                  {row.data ? (
                    <p className="break-all text-xs text-muted-foreground">
                      {JSON.stringify(row.data)}
                    </p>
                  ) : null}
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
