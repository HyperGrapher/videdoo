import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { type ApplicationStatus } from '@videdoo/shared';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';
import { PageHeader } from '@videdoo/ui/patterns';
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

  return (
    <>
      <PageHeader title={t('adminApps.title')} />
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
        <ul className="flex flex-col gap-3" data-testid="applications-list">
          {rows.map((row) => (
            <li key={row._id}>
              <Card>
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="font-semibold">{row.displayName}</p>
                    <p className="text-sm text-muted-foreground">{row.email}</p>
                    <p className="text-sm">{row.headline}</p>
                    <p className="text-xs text-muted-foreground">
                      {row.type ? t(`teachers.types.${row.type}`) : ''} ·{' '}
                      {row.teachingLanguages.map((l) => names(l.code)).join(', ')}
                      {row.submittedAt
                        ? ` · ${t('adminApps.submittedAt', { date: money.dateTime(row.submittedAt) })}`
                        : ''}
                    </p>
                  </div>
                  <RouterLink
                    href={`/admin/applications/${row._id}`}
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    {t('adminApps.open')}
                    <span className="sr-only"> — {row.displayName}</span>
                  </RouterLink>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
