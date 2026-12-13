import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

/** The latest in-app notifications, also in the bell. */
export function NotificationsCard() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const rows = useQuery(api.notifications.list);
  const markAllRead = useMutation(api.notifications.markAllRead);
  const unread = rows?.filter((row) => row.readAt === undefined).length ?? 0;

  return (
    <Card data-testid="notifications-card">
      <CardHeader>
        <CardTitle className="flex items-center justify-between gap-2">
          <h2>{t('notifications.title')}</h2>
          {unread > 0 ? (
            <Button size="sm" variant="outline" onClick={() => void markAllRead({})}>
              {t('notifications.markRead')}
            </Button>
          ) : null}
        </CardTitle>
      </CardHeader>
      <CardContent>
        {rows === undefined ? (
          <output className="text-sm text-muted-foreground">{t('auth.loading')}</output>
        ) : rows.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('notifications.empty')}</p>
        ) : (
          <ul className="flex flex-col gap-2">
            {rows.slice(0, 8).map((row) => (
              <li key={row._id} className="text-sm" data-unread={row.readAt === undefined}>
                <RouterLink
                  href={row.href}
                  className={cn(
                    'underline-offset-4 hover:underline',
                    row.readAt === undefined ? 'font-medium' : 'text-muted-foreground',
                  )}
                >
                  {t(`notifications.kinds.${row.kind}`, {
                    name: row.data?.name ?? '',
                    time: row.data?.startsAt ? money.dateTime(row.data.startsAt) : '',
                    days: row.data?.days ?? 0,
                    hours: row.data?.hours ?? 0,
                  })}
                </RouterLink>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}
