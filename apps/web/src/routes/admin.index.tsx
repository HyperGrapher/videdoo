import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { api } from '@videdoo/backend/api';
import { useTranslation } from 'react-i18next';
import { RouterLink } from '~/components/router-link';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';

export const Route = createFileRoute('/admin/')({ component: AdminHome });

function AdminHome() {
  const { t } = useTranslation('common');
  // The server checks the admin role itself; this query only succeeds for admins.
  const access = useQuery(api.admin.access, {});
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>{t('admin.title')}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2 text-sm text-muted-foreground">
        <p>{t('admin.body')}</p>
        {access ? (
          <p data-testid="admin-server-check">
            {t('admin.accessOk', { name: access.displayName })}
          </p>
        ) : null}
        <ul className="flex flex-wrap gap-x-4 gap-y-1" data-testid="admin-sections">
          {(
            [
              ['/admin/payouts', 'nav.payouts'],
              ['/admin/lessons', 'nav.lessons'],
              ['/admin/ledger', 'nav.ledger'],
              ['/admin/users', 'nav.users'],
              ['/admin/settings', 'nav.platformSettings'],
              ['/admin/audit', 'nav.audit'],
            ] as const
          ).map(([href, label]) => (
            <li key={href}>
              <RouterLink href={href} className="text-foreground underline">
                {t(label)}
              </RouterLink>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}
