import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { api } from '@videdoo/backend/api';
import { useTranslation } from 'react-i18next';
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
      </CardContent>
    </Card>
  );
}
