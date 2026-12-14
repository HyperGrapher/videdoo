import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { BellIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CountBadge, iconButton } from '@videdoo/ui/app-shell';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { cn } from '@videdoo/ui/lib/utils';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

/** The bell in the top bar: unread count, the latest notifications, and where each one leads. */
export function NotificationsBell() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const rows = useQuery(api.notifications.list);
  const markAllRead = useMutation(api.notifications.markAllRead);
  const markRead = useMutation(api.notifications.markRead);
  const unread = rows?.filter((row) => row.readAt === undefined).length ?? 0;
  const label =
    unread > 0 ? t('shell.notificationsUnread', { count: unread }) : t('shell.notifications');

  return (
    <DropdownMenu>
      <DropdownMenuTrigger
        aria-label={label}
        className={cn(iconButton, 'relative')}
        data-testid="notifications-bell"
      >
        <BellIcon aria-hidden="true" className="size-5" />
        <CountBadge count={unread} />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="max-h-96 w-80 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel className="text-sm font-semibold text-foreground">
            {t('notifications.title')}
          </DropdownMenuLabel>
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        {rows === undefined ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">{t('auth.loading')}</p>
        ) : rows.length === 0 ? (
          <p className="px-2 py-1.5 text-sm text-muted-foreground">{t('notifications.empty')}</p>
        ) : (
          rows.slice(0, 10).map((row) => (
            <DropdownMenuItem
              key={row._id}
              render={<RouterLink href={row.href} />}
              nativeButton={false}
              data-unread={row.readAt === undefined}
              onClick={() => {
                if (row.readAt === undefined) void markRead({ id: row._id });
              }}
              className="items-start whitespace-normal"
            >
              <span className={row.readAt === undefined ? 'font-medium' : 'text-muted-foreground'}>
                {t(`notifications.kinds.${row.kind}`, {
                  name: row.data?.name ?? '',
                  time: row.data?.startsAt ? money.dateTime(row.data.startsAt) : '',
                  days: row.data?.days ?? 0,
                  hours: row.data?.hours ?? 0,
                })}
              </span>
            </DropdownMenuItem>
          ))
        )}
        {unread > 0 ? (
          <>
            <DropdownMenuSeparator />
            <DropdownMenuItem onClick={() => void markAllRead({})}>
              {t('notifications.markRead')}
            </DropdownMenuItem>
          </>
        ) : null}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
