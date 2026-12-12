import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { api } from '@videdoo/backend/api';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { NotificationsCard } from '~/components/notifications-card';

export const Route = createFileRoute('/teach/')({ component: TeacherHome });

function TeacherHome() {
  const { t } = useTranslation('common');
  // Teacher functions are checked on the server; this query only succeeds for the teacher role.
  const access = useQuery(api.teacher.access, {});
  return (
    <>
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>{t('teach.title')}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="text-sm text-muted-foreground" data-testid="teach-home">
          {t('teach.body')}
          {access ? <span className="sr-only">{access.displayName}</span> : null}
        </CardContent>
      </Card>
      <NotificationsCard />
    </>
  );
}
