import { api } from '@videdoo/backend/api';
import type { FunctionReturnType } from 'convex/server';
import { useRouterState } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { BellIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { CountBadge, iconButton } from '@videdoo/ui/app-shell';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button } from '@videdoo/ui/components/ui/button';
import { Popover, PopoverContent, PopoverTrigger } from '@videdoo/ui/components/ui/popover';
import {
  Sheet,
  SheetContent,
  SheetDescription,
  SheetHeader,
  SheetTitle,
} from '@videdoo/ui/components/ui/sheet';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@videdoo/ui/components/ui/tabs';
import { useMediaQuery } from '@videdoo/ui/hooks/use-media-query';
import { cn } from '@videdoo/ui/lib/utils';
import { PersonAvatar } from '@videdoo/ui/patterns';
import { useNow } from '~/lib/use-now';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

type Row = FunctionReturnType<typeof api.notifications.list>[number];

/** Which side of the app a path belongs to: teaching, learning or neither. */
function areaOf(path: string): 'teach' | 'app' | null {
  if (path.startsWith('/teach')) return 'teach';
  if (path.startsWith('/app')) return 'app';
  return null;
}

/** "5 min ago", "yesterday", "3 days ago": short, in the UI language. */
function useAgo() {
  const { i18n } = useTranslation('common');
  const now = useNow(60_000);
  const format = useMemo(
    () => new Intl.RelativeTimeFormat(i18n.language, { numeric: 'auto', style: 'short' }),
    [i18n.language],
  );
  return (at: number) => {
    const minutes = Math.round((at - now) / 60_000);
    if (Math.abs(minutes) < 1) return format.format(0, 'minute');
    if (Math.abs(minutes) < 60) return format.format(minutes, 'minute');
    const hours = Math.round(minutes / 60);
    if (Math.abs(hours) < 24) return format.format(hours, 'hour');
    return format.format(Math.round(hours / 24), 'day');
  };
}

/** The list inside the bell: tabs All and Unread, one row per notification, Mark all as read. */
function NotificationsPanel({ rows, onNavigate }: { rows: Row[]; onNavigate: () => void }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const ago = useAgo();
  const markRead = useMutation(api.notifications.markRead);
  const markAllRead = useMutation(api.notifications.markAllRead);
  const pathname = useRouterState({ select: (state) => state.location.pathname });
  const here = areaOf(pathname);
  const [tab, setTab] = useState<'all' | 'unread'>('all');
  const unread = rows.filter((row) => row.readAt === undefined);

  const list = (items: Row[], empty: string) =>
    items.length === 0 ? (
      <p className="px-3 py-6 text-center text-sm text-muted-foreground">{empty}</p>
    ) : (
      <ul className="flex flex-col" aria-label={t('notifications.title')}>
        {items.slice(0, 20).map((row) => {
          const isUnread = row.readAt === undefined;
          const area = areaOf(row.href);
          const otherMode = area !== null && here !== null && area !== here;
          return (
            <li key={row._id}>
              <RouterLink
                href={row.href}
                data-unread={isUnread}
                onClick={() => {
                  if (isUnread) void markRead({ id: row._id });
                  onNavigate();
                }}
                className="flex items-start gap-3 rounded-lg px-3 py-2.5 outline-none hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                {row.data?.name ? (
                  <PersonAvatar person={{ name: row.data.name }} size="sm" />
                ) : (
                  <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground">
                    <BellIcon aria-hidden="true" className="size-4" />
                  </span>
                )}
                <span className="flex min-w-0 flex-1 flex-col gap-1">
                  <span
                    className={cn('text-sm', isUnread ? 'font-medium' : 'text-muted-foreground')}
                  >
                    {t(`notifications.kinds.${row.kind}`, {
                      name: row.data?.name ?? '',
                      time: row.data?.startsAt ? money.dateTime(row.data.startsAt) : '',
                      days: row.data?.days ?? 0,
                      hours: row.data?.hours ?? 0,
                    })}
                  </span>
                  <span className="flex flex-wrap items-center gap-2 text-caption text-muted-foreground">
                    {ago(row.createdAt)}
                    {otherMode ? (
                      <Badge variant="outline">{t(`notifications.area.${area}`)}</Badge>
                    ) : null}
                  </span>
                </span>
                {isUnread ? (
                  <span className="mt-1.5 shrink-0">
                    <span
                      aria-hidden="true"
                      className="block size-2 rounded-full bg-brand-emphasis"
                    />
                    <span className="sr-only">{t('notifications.unreadDot')}</span>
                  </span>
                ) : null}
              </RouterLink>
            </li>
          );
        })}
      </ul>
    );

  return (
    <Tabs
      value={tab}
      onValueChange={(value) => setTab(value as 'all' | 'unread')}
      className="min-h-0 flex-1"
    >
      <div className="flex items-center justify-between gap-2 px-1">
        <TabsList aria-label={t('notifications.title')}>
          <TabsTrigger value="all">{t('notifications.tabs.all')}</TabsTrigger>
          <TabsTrigger value="unread">
            {t('notifications.tabs.unread', { count: unread.length })}
          </TabsTrigger>
        </TabsList>
        {unread.length > 0 ? (
          <Button variant="ghost" size="sm" onClick={() => void markAllRead({})}>
            {t('notifications.markRead')}
          </Button>
        ) : null}
      </div>
      <div className="max-h-[min(24rem,60dvh)] overflow-y-auto sm:max-h-96">
        <TabsContent value="all">{list(rows, t('notifications.empty'))}</TabsContent>
        <TabsContent value="unread">{list(unread, t('notifications.caughtUp'))}</TabsContent>
      </div>
    </Tabs>
  );
}

/**
 * The bell in the top bar (spec §6.4): unread count; a 380 px popover on larger screens and a full
 * sheet on phones, with tabs All and Unread, avatars, relative times and unread dots. A row opens
 * its target, which switches mode when it belongs to the other one.
 */
export function NotificationsBell() {
  const { t } = useTranslation('common');
  const rows = useQuery(api.notifications.list);
  const [open, setOpen] = useState(false);
  const phone = !useMediaQuery('(min-width: 640px)');
  const unread = rows?.filter((row) => row.readAt === undefined).length ?? 0;
  const label =
    unread > 0 ? t('shell.notificationsUnread', { count: unread }) : t('shell.notifications');
  const icon = (
    <>
      <BellIcon aria-hidden="true" className="size-5" />
      <CountBadge count={unread} />
    </>
  );
  const body =
    rows === undefined ? (
      <p className="px-3 py-6 text-center text-sm text-muted-foreground">{t('auth.loading')}</p>
    ) : (
      <NotificationsPanel rows={rows} onNavigate={() => setOpen(false)} />
    );

  if (phone) {
    return (
      <>
        <button
          type="button"
          aria-label={label}
          aria-haspopup="dialog"
          className={cn(iconButton, 'relative')}
          data-testid="notifications-bell"
          onClick={() => setOpen(true)}
        >
          {icon}
        </button>
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetContent
            side="right"
            className="gap-0 data-[side=right]:w-full data-[side=right]:sm:max-w-none"
            data-testid="notifications-sheet"
          >
            <SheetHeader className="px-4 pt-4 pb-2">
              <SheetTitle className="text-title">{t('notifications.title')}</SheetTitle>
              <SheetDescription className="sr-only">
                {t('notifications.description')}
              </SheetDescription>
            </SheetHeader>
            <div className="flex min-h-0 flex-1 flex-col overflow-y-auto px-3 pb-4">{body}</div>
          </SheetContent>
        </Sheet>
      </>
    );
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger
        aria-label={label}
        className={cn(iconButton, 'relative')}
        data-testid="notifications-bell"
      >
        {icon}
      </PopoverTrigger>
      <PopoverContent
        align="end"
        className="w-[380px] max-w-[calc(100vw-1rem)] gap-1 p-2"
        aria-label={t('notifications.title')}
      >
        <h2 className="px-3 pt-1 text-sm font-semibold">{t('notifications.title')}</h2>
        {body}
      </PopoverContent>
    </Popover>
  );
}
