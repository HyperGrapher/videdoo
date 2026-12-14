import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import {
  ArrowLeftIcon,
  BanIcon,
  FlagIcon,
  InfoIcon,
  MessagesSquareIcon,
  MoreHorizontalIcon,
  SearchIcon,
  SendHorizontalIcon,
  ShieldCheckIcon,
  UserIcon,
} from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  MESSAGE_MAX_CHARS,
  REPORT_NOTE_MAX_CHARS,
  messageFormSchema,
  reportFormSchema,
  type MessageFormInput,
  type ReportFormInput,
} from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { Field, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { cn } from '@videdoo/ui/lib/utils';
import { m, useReducedMotion } from '@videdoo/ui/motion';
import { EmptyState, Loadable, PersonAvatar } from '@videdoo/ui/patterns';
import { errorCode } from '~/lib/errors';
import { threadItems, whenKind } from '~/lib/message-time';
import { useCurrentUser } from './current-user';
import { RouterLink } from './router-link';
import { useTimeZone } from './student-lesson-parts';

type Area = 'app' | 'teach';

/** Fills the space between the top bar and the page's bottom padding (or the phone tab bar). */
const PANE_HEIGHT =
  'h-[calc(100dvh-10.5rem-env(safe-area-inset-bottom))] min-h-[420px] md:h-[calc(100dvh-124px)]';

/** The counter shows once a message gets this close to the limit. */
const COUNTER_FROM = MESSAGE_MAX_CHARS - 200;

/**
 * Conversations (plan/08 "Messaging", design spec §8.9): the list beside the open conversation,
 * full height with panes that scroll. Phones show one pane at a time.
 */
export function MessagesPage({
  area,
  conversationId,
}: {
  area: Area;
  conversationId: string | undefined;
}) {
  const { t } = useTranslation('common');
  const conversations = useQuery(api.messages.listConversations);
  const selected = conversations?.find((c) => c._id === conversationId);
  const state = useCurrentUser();
  const dualRole =
    state.status === 'ready' &&
    state.user.roles.includes('student') &&
    state.user.roles.includes('teacher');
  // Preselected to the current mode (design spec §7.5); filtered here, no backend change.
  const [filter, setFilter] = useState<RoleFilter>(area === 'teach' ? 'teaching' : 'learning');
  const [search, setSearch] = useState('');
  // A conversation opened by link (`?c=`, a notification) must show in the list: once per
  // conversation, move the chip to the role it belongs to, so choosing a chip later still sticks.
  const [syncedId, setSyncedId] = useState<string | undefined>();
  if (selected && dualRole && selected._id !== syncedId) {
    setSyncedId(selected._id);
    const needed: RoleFilter = selected.myRole === 'student' ? 'learning' : 'teaching';
    if (filter !== 'all' && filter !== needed) setFilter(needed);
  }
  const byRole = dualRole
    ? filterConversations(conversations ?? [], filter)
    : (conversations ?? []);
  const shown = searchConversations(byRole, search);

  if (conversations !== undefined && conversations.length === 0) {
    return (
      <Card className="py-0" data-testid="messages-empty">
        <EmptyState
          icon={MessagesSquareIcon}
          title={t('messages.title')}
          headingLevel={2}
          body={area === 'app' ? t('messages.emptyStudent') : t('messages.emptyTeacher')}
          action={
            area === 'app' ? (
              <RouterLink href="/teachers" className={buttonVariants()}>
                {t('myTeachers.findTeacher')}
              </RouterLink>
            ) : null
          }
        />
        <h1 className="sr-only">{t('messages.title')}</h1>
      </Card>
    );
  }

  return (
    <div className={cn('grid gap-4 md:grid-cols-[320px_minmax(0,1fr)]', PANE_HEIGHT)}>
      <Card className={cn('min-h-0 gap-0 py-0', selected ? 'hidden md:flex' : 'flex')}>
        <div className="flex flex-col gap-3 border-b p-4">
          <h1 className="text-heading font-semibold tracking-tight">{t('messages.title')}</h1>
          {dualRole ? <RoleFilterChips value={filter} onChange={setFilter} /> : null}
          <div className="relative">
            <SearchIcon
              className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
              aria-hidden
            />
            <Input
              type="search"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder={t('messages.search')}
              aria-label={t('messages.search')}
              className="pl-8"
              data-testid="messages-search"
            />
          </div>
        </div>
        <Loadable
          loading={conversations === undefined}
          skeleton={<ConversationListSkeleton />}
          className="min-h-0 flex-1 overflow-y-auto"
        >
          <ConversationList
            area={area}
            conversations={shown}
            selectedId={selected?._id}
            filtered={(conversations?.length ?? 0) > 0}
          />
        </Loadable>
      </Card>
      <Card
        className={cn('min-h-0 gap-0 py-0', selected ? 'flex' : 'hidden md:flex')}
        data-testid={selected ? 'thread' : undefined}
      >
        {selected ? (
          <>
            <h1 className="sr-only md:hidden">{t('messages.title')}</h1>
            <Thread key={selected._id} area={area} conversation={selected} />
          </>
        ) : (
          <div className="m-auto flex max-w-xs flex-col items-center gap-3 p-6 text-center">
            <span className="flex size-14 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground">
              <MessagesSquareIcon className="size-7" aria-hidden />
            </span>
            <p className="font-medium">{t('messages.pickTitle')}</p>
            <p className="text-sm text-muted-foreground">{t('messages.pickHint')}</p>
          </div>
        )}
      </Card>
    </div>
  );
}

type ConversationRow = NonNullable<
  ReturnType<typeof useQuery<typeof api.messages.listConversations>>
>[number];

export type RoleFilter = 'all' | 'learning' | 'teaching';

/** Learning: conversations where I am the student. Teaching: where I am the teacher. */
export function filterConversations<T extends { myRole: 'student' | 'teacher' }>(
  rows: T[],
  filter: RoleFilter,
): T[] {
  if (filter === 'all') return rows;
  const role = filter === 'learning' ? 'student' : 'teacher';
  return rows.filter((row) => row.myRole === role);
}

/** Search over the loaded names and previews, ignoring case and accents. */
export function searchConversations<
  T extends { otherName: string; lastMessage: { body: string } | null },
>(rows: T[], query: string): T[] {
  const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const needle = fold(query.trim());
  if (!needle) return rows;
  return rows.filter(
    (row) =>
      fold(row.otherName).includes(needle) || fold(row.lastMessage?.body ?? '').includes(needle),
  );
}

function RoleFilterChips({
  value,
  onChange,
}: {
  value: RoleFilter;
  onChange: (value: RoleFilter) => void;
}) {
  const { t } = useTranslation('common');
  const options: RoleFilter[] = ['all', 'learning', 'teaching'];
  return (
    <fieldset className="flex flex-wrap gap-2" data-testid="messages-filter">
      <legend className="sr-only">{t('messages.filter.label')}</legend>
      {options.map((option) => (
        <button
          key={option}
          type="button"
          aria-pressed={value === option}
          onClick={() => onChange(option)}
          className={cn(
            'inline-flex h-8 items-center rounded-full border px-3.5 text-sm font-medium outline-none transition-[background-color,color,transform] duration-fast active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50',
            value === option
              ? 'border-transparent bg-brand-soft text-brand-soft-foreground'
              : 'border-border bg-card text-foreground hover:bg-muted',
          )}
        >
          {t(`messages.filter.${option}`)}
        </button>
      ))}
    </fieldset>
  );
}

/** "14:05" today, "Yesterday", a weekday this week, else a short date. */
function useWhen() {
  const { t, i18n } = useTranslation('common');
  const timeZone = useTimeZone();
  return useMemo(() => {
    const time = new Intl.DateTimeFormat(i18n.language, { timeStyle: 'short', timeZone });
    const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone });
    const weekdayLong = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', timeZone });
    const date = new Intl.DateTimeFormat(i18n.language, {
      day: 'numeric',
      month: 'short',
      timeZone,
    });
    const dateLong = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'long', timeZone });
    return {
      timeZone,
      time: (ms: number) => time.format(ms),
      /** For a list row. */
      short: (ms: number) => {
        const kind = whenKind(ms, Date.now(), timeZone);
        if (kind === 'today') return time.format(ms);
        if (kind === 'yesterday') return t('messages.yesterday');
        if (kind === 'weekday') return weekday.format(ms);
        return date.format(ms);
      },
      /** For a day separator. */
      day: (ms: number) => {
        const kind = whenKind(ms, Date.now(), timeZone);
        if (kind === 'today') return t('messages.today');
        if (kind === 'yesterday') return t('messages.yesterday');
        if (kind === 'weekday') return weekdayLong.format(ms);
        return dateLong.format(ms);
      },
    };
  }, [i18n.language, timeZone, t]);
}

function ConversationListSkeleton() {
  return (
    <div className="flex flex-col gap-1 p-2">
      {[0, 1, 2, 3].map((index) => (
        <div key={index} className="flex items-center gap-3 p-2">
          <Skeleton className="size-10 shrink-0 rounded-full" />
          <div className="flex flex-1 flex-col gap-1.5">
            <Skeleton className="h-4 w-28" />
            <Skeleton className="h-3 w-full" />
          </div>
        </div>
      ))}
    </div>
  );
}

function ConversationList({
  area,
  conversations,
  selectedId,
  filtered,
}: {
  area: Area;
  conversations: ConversationRow[];
  selectedId?: string;
  /** The list is empty because of the chips or the search, not because there are none. */
  filtered: boolean;
}) {
  const { t } = useTranslation('common');
  const when = useWhen();
  const reduce = useReducedMotion();
  if (conversations.length === 0) {
    return (
      <p className="p-4 text-sm text-muted-foreground" data-testid="messages-filtered-empty">
        {filtered ? t('messages.filter.empty') : t('messages.noMessages')}
      </p>
    );
  }
  return (
    <ul
      aria-label={t('messages.list')}
      className="flex flex-col p-2"
      data-testid="conversation-list"
    >
      {conversations.map((c) => {
        const blocked = c.blockedByMe || c.blockedMe;
        const unread = c.unread > 0;
        return (
          <m.li key={c._id} layout={reduce ? false : 'position'} transition={{ duration: 0.2 }}>
            <RouterLink
              href={`/${area}/messages?c=${c._id}`}
              aria-current={c._id === selectedId ? 'page' : undefined}
              className={cn(
                'flex items-center gap-3 rounded-lg p-2 outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                c._id === selectedId && 'bg-brand-soft hover:bg-brand-soft',
                blocked && 'opacity-60',
              )}
            >
              <PersonAvatar person={{ name: c.otherName }} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="flex items-baseline justify-between gap-2">
                  <span
                    className={cn('truncate text-sm', unread ? 'font-semibold' : 'font-medium')}
                  >
                    {c.otherName}
                  </span>
                  {c.lastMessage ? (
                    <span
                      className={cn(
                        'shrink-0 text-caption tabular-nums',
                        unread ? 'font-medium text-brand-emphasis' : 'text-muted-foreground',
                      )}
                    >
                      {when.short(c.lastMessageAt)}
                    </span>
                  ) : null}
                </span>
                <span className="flex items-center justify-between gap-2">
                  <span
                    className={cn(
                      'truncate text-small',
                      unread ? 'text-foreground' : 'text-muted-foreground',
                    )}
                  >
                    {blocked
                      ? t('messages.blockedRow')
                      : c.lastMessage
                        ? `${c.lastMessage.mine ? t('messages.you') : ''}${c.lastMessage.body}`
                        : t('messages.noMessages')}
                  </span>
                  {unread ? (
                    <span className="flex shrink-0 items-center">
                      <span className="size-2 rounded-full bg-brand" aria-hidden />
                      <span className="sr-only">{t('messages.unread', { count: c.unread })}</span>
                    </span>
                  ) : null}
                </span>
              </span>
            </RouterLink>
          </m.li>
        );
      })}
    </ul>
  );
}

function ThreadSkeleton() {
  const widths = ['w-2/5', 'w-1/2', 'w-1/3', 'w-3/5', 'w-1/4'];
  return (
    <div className="flex flex-col gap-3 p-4">
      {widths.map((width, index) => (
        <Skeleton
          key={width}
          className={cn('h-9 rounded-2xl', width, index % 2 === 1 && 'self-end')}
        />
      ))}
    </div>
  );
}

function Thread({ area, conversation }: { area: Area; conversation: ConversationRow }) {
  const { t } = useTranslation('common');
  const when = useWhen();
  const reduce = useReducedMotion();
  const conversationId = conversation._id as Id<'conversations'>;
  const thread = useQuery(api.messages.thread, { conversationId });
  const markRead = useMutation(api.messages.markRead);
  const block = useMutation(api.messages.block);
  const unblock = useMutation(api.messages.unblock);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  // Messages already there when the thread opens do not animate; new ones slide up.
  const [initialIds, setInitialIds] = useState<Set<string> | null>(null);
  if (thread && initialIds === null) {
    setInitialIds(new Set(thread.messages.map((message) => message._id)));
  }

  const unreadFromOther = thread?.messages.filter((m) => !m.mine && !m.read).length ?? 0;
  useEffect(() => {
    if (unreadFromOther > 0) void markRead({ conversationId });
  }, [unreadFromOther, conversationId, markRead]);
  const count = thread?.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [count]);

  const items = useMemo(
    () => (thread ? threadItems(thread.messages, when.timeZone) : []),
    [thread, when.timeZone],
  );
  const lastFromOther = thread?.messages.findLast((message) => !message.mine);
  const blocked = thread ? thread.blockedByMe || thread.blockedMe : false;
  const name = thread?.otherName ?? conversation.otherName;
  const theirRole = conversation.myRole === 'student' ? 'teacher' : 'student';

  return (
    <div className="flex min-h-0 flex-1 flex-col">
      <header className="flex items-center gap-3 border-b p-3 md:px-4">
        <RouterLink
          href={`/${area}/messages`}
          className={cn(buttonVariants({ variant: 'ghost', size: 'icon-sm' }), 'md:hidden')}
          aria-label={t('messages.back')}
        >
          <ArrowLeftIcon aria-hidden />
        </RouterLink>
        <PersonAvatar person={{ name }} />
        <div className="flex min-w-0 flex-1 flex-col">
          <h2 className="truncate text-sm font-semibold">{name}</h2>
          <p className="truncate text-caption text-muted-foreground">
            {t(`messages.role.${theirRole}`)}
          </p>
        </div>
        {thread?.otherProfileId ? (
          <RouterLink
            href={`/teachers/${thread.otherProfileId}`}
            className={cn(buttonVariants({ variant: 'outline', size: 'sm' }), 'max-sm:hidden')}
          >
            <UserIcon aria-hidden />
            {t('messages.profile')}
          </RouterLink>
        ) : null}
        {thread ? (
          <DropdownMenu>
            <DropdownMenuTrigger
              render={
                <Button
                  variant="ghost"
                  size="icon-sm"
                  aria-label={t('messages.more', { name })}
                  data-testid="thread-menu"
                />
              }
            >
              <MoreHorizontalIcon aria-hidden />
            </DropdownMenuTrigger>
            <DropdownMenuContent align="end" className="w-56">
              {thread.otherProfileId ? (
                <DropdownMenuItem
                  className="sm:hidden"
                  render={<RouterLink href={`/teachers/${thread.otherProfileId}`} />}
                >
                  <UserIcon aria-hidden />
                  {t('messages.profile')}
                </DropdownMenuItem>
              ) : null}
              {lastFromOther ? (
                <DropdownMenuItem
                  disabled={reported === lastFromOther._id}
                  onClick={() => setReporting(lastFromOther._id)}
                >
                  <FlagIcon aria-hidden />
                  {t('messages.reportLast')}
                </DropdownMenuItem>
              ) : null}
              <DropdownMenuItem
                variant={thread.blockedByMe ? 'default' : 'destructive'}
                onClick={() =>
                  void (thread.blockedByMe
                    ? unblock({ userId: thread.otherUserId })
                    : block({ userId: thread.otherUserId }))
                }
              >
                {thread.blockedByMe ? <ShieldCheckIcon aria-hidden /> : <BanIcon aria-hidden />}
                {thread.blockedByMe ? t('messages.unblock') : t('messages.block')}
              </DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu>
        ) : null}
      </header>
      <div
        role="log"
        aria-label={t('messages.thread', { name })}
        className="min-h-0 flex-1 overflow-y-auto px-3 py-4 md:px-4"
      >
        <Loadable loading={thread === undefined} skeleton={<ThreadSkeleton />}>
          {thread && !thread.contactAllowed ? (
            <p className="mb-4 flex items-start gap-2 rounded-lg bg-info-soft p-3 text-small text-info-soft-foreground">
              <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t('messages.contactNotice')}
            </p>
          ) : null}
          <ol className="flex flex-col">
            {thread && thread.messages.length === 0 ? (
              <li className="py-8 text-center text-sm text-muted-foreground">
                {t('messages.noMessages')}
              </li>
            ) : null}
            {items.map((item) => {
              if (item.type === 'day') {
                return (
                  <li key={`day-${item.key}`} className="my-3 flex items-center gap-3">
                    <span className="h-px flex-1 bg-border" aria-hidden />
                    <span className="text-caption font-medium text-muted-foreground">
                      {when.day(item.at)}
                    </span>
                    <span className="h-px flex-1 bg-border" aria-hidden />
                  </li>
                );
              }
              const message = item.message;
              const animate = !reduce && initialIds !== null && !initialIds.has(message._id);
              return (
                <m.li
                  key={message._id}
                  data-mine={message.mine}
                  initial={animate ? { opacity: 0, y: 8 } : false}
                  animate={{ opacity: 1, y: 0 }}
                  transition={{ duration: 0.2, ease: 'easeOut' }}
                  className={cn(
                    'group/message flex flex-col gap-1',
                    message.mine ? 'items-end' : 'items-start',
                    item.first ? 'mt-3 first:mt-0' : 'mt-0.5',
                  )}
                >
                  <div
                    className={cn(
                      'max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words whitespace-pre-wrap md:max-w-[70%]',
                      message.mine ? 'bg-brand text-brand-foreground' : 'bg-muted text-foreground',
                      message.mine && !item.last && 'rounded-br-md',
                      message.mine && !item.first && 'rounded-tr-md',
                      !message.mine && !item.last && 'rounded-bl-md',
                      !message.mine && !item.first && 'rounded-tl-md',
                    )}
                    title={when.time(message.createdAt)}
                  >
                    <span className="sr-only">
                      {message.mine ? t('messages.mine') : name}, {when.time(message.createdAt)}
                      :{' '}
                    </span>
                    {message.body}
                  </div>
                  {message.blockedContent ? (
                    <p className="flex max-w-[85%] items-start gap-1.5 rounded-lg bg-info-soft px-2.5 py-1.5 text-caption text-info-soft-foreground md:max-w-[70%]">
                      <InfoIcon className="mt-px size-3.5 shrink-0" aria-hidden />
                      {t('messages.contactRemoved')}
                    </p>
                  ) : null}
                  {item.last || !message.mine ? (
                    <div
                      className={cn(
                        'flex items-center gap-2 text-caption text-muted-foreground',
                        !item.last &&
                          'sr-only group-hover/message:not-sr-only group-focus-within/message:not-sr-only',
                      )}
                    >
                      {item.last ? (
                        <span aria-hidden className="tabular-nums">
                          {when.time(message.createdAt)}
                        </span>
                      ) : null}
                      {!message.mine ? (
                        reported === message._id ? (
                          <output>{t('messages.reported')}</output>
                        ) : (
                          <button
                            type="button"
                            className="rounded-sm underline-offset-4 hover:text-foreground hover:underline focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none"
                            onClick={() =>
                              setReporting(reporting === message._id ? null : message._id)
                            }
                          >
                            {t('messages.report')}
                          </button>
                        )
                      ) : null}
                    </div>
                  ) : null}
                  {reporting === message._id ? (
                    <ReportForm
                      messageId={message._id}
                      onDone={(sent) => {
                        setReporting(null);
                        if (sent) setReported(message._id);
                      }}
                    />
                  ) : null}
                </m.li>
              );
            })}
          </ol>
          <div ref={endRef} />
        </Loadable>
      </div>
      {thread === undefined ? null : blocked ? (
        <p
          className="flex items-center gap-2 border-t p-4 text-sm text-muted-foreground"
          data-testid="blocked-note"
        >
          <BanIcon className="size-4 shrink-0" aria-hidden />
          {thread.blockedByMe
            ? t('messages.blockedByMe', { name })
            : t('messages.blockedMe', { name })}
        </p>
      ) : (
        <Composer conversationId={conversationId} />
      )}
    </div>
  );
}

function Composer({ conversationId }: { conversationId: Id<'conversations'> }) {
  const { t } = useTranslation('common');
  const send = useMutation(api.messages.send);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const { register, handleSubmit, reset, control, formState } = useForm<MessageFormInput>({
    resolver: zodResolver(messageFormSchema),
    defaultValues: { body: '' },
  });
  const length = (useWatch({ control, name: 'body' }) ?? '').length;
  const hasText = length > 0;

  const submit = handleSubmit(async (values) => {
    setNotice(null);
    setError(null);
    try {
      const result = await send({ conversationId, body: values.body });
      reset({ body: '' });
      if (result.blockedContent) setNotice(t('messages.contactRemoved'));
    } catch (e) {
      setError(
        t(`messages.errors.${errorCode(e) ?? 'generic'}`, {
          defaultValue: t('messages.errors.generic'),
        }),
      );
    }
  });

  return (
    <form noValidate className="flex flex-col gap-1.5 border-t p-3 md:px-4" onSubmit={submit}>
      <div className="flex items-end gap-2">
        <Field data-invalid={Boolean(formState.errors.body)} className="flex-1">
          <FieldLabel htmlFor="message-body" className="sr-only">
            {t('messages.composerLabel')}
          </FieldLabel>
          <Textarea
            id="message-body"
            rows={1}
            maxLength={MESSAGE_MAX_CHARS}
            placeholder={t('messages.composerPlaceholder')}
            aria-describedby="message-hint"
            aria-invalid={Boolean(formState.errors.body)}
            className="max-h-40 min-h-10 resize-none"
            {...register('body')}
            onKeyDown={(event) => {
              // Enter sends, Shift+Enter is a new line; never while an IME is composing.
              if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                event.preventDefault();
                void submit();
              }
            }}
          />
        </Field>
        <Button
          type="submit"
          variant="brand"
          size="icon"
          aria-label={t('messages.send')}
          disabled={formState.isSubmitting}
          className={cn(
            'size-10 shrink-0 rounded-full transition-[transform,opacity] duration-fast',
            hasText ? 'scale-100 opacity-100' : 'scale-90 opacity-60',
          )}
        >
          <SendHorizontalIcon aria-hidden />
        </Button>
      </div>
      <div className="flex min-h-4 items-center justify-between gap-3 text-caption text-muted-foreground">
        <span id="message-hint">{t('messages.enterHint')}</span>
        {length >= COUNTER_FROM ? (
          <span
            className={cn('tabular-nums', length >= MESSAGE_MAX_CHARS && 'text-destructive')}
            data-testid="message-counter"
          >
            {t('messages.charCount', { count: length, max: MESSAGE_MAX_CHARS })}
          </span>
        ) : null}
      </div>
      {formState.errors.body ? (
        <FieldError>{t('messages.errors.INVALID_MESSAGE')}</FieldError>
      ) : null}
      <output
        className="text-small text-muted-foreground empty:hidden"
        data-testid="composer-status"
      >
        {notice}
      </output>
      {error ? (
        <p role="alert" className="text-small text-destructive">
          {error}
        </p>
      ) : null}
    </form>
  );
}

function ReportForm({ messageId, onDone }: { messageId: string; onDone: (sent: boolean) => void }) {
  const { t } = useTranslation('common');
  const report = useMutation(api.messages.reportMessage);
  const { register, handleSubmit, formState } = useForm<ReportFormInput>({
    resolver: zodResolver(reportFormSchema),
    defaultValues: { note: '' },
  });
  return (
    <form
      noValidate
      className="flex w-full max-w-[85%] flex-col gap-2 rounded-xl border bg-card p-3 md:max-w-[70%]"
      aria-label={t('messages.reportTitle')}
      onSubmit={handleSubmit(async (values) => {
        try {
          await report({ messageId: messageId as Id<'messages'>, note: values.note });
          onDone(true);
        } catch {
          onDone(false);
        }
      })}
    >
      <Field>
        <FieldLabel htmlFor={`report-${messageId}`}>{t('messages.reportNote')}</FieldLabel>
        <Textarea
          id={`report-${messageId}`}
          rows={2}
          maxLength={REPORT_NOTE_MAX_CHARS}
          {...register('note')}
        />
      </Field>
      <div className="flex gap-2">
        <Button type="submit" size="sm" disabled={formState.isSubmitting}>
          {t('messages.reportSend')}
        </Button>
        <Button type="button" size="sm" variant="outline" onClick={() => onDone(false)}>
          {t('messages.reportCancel')}
        </Button>
      </div>
    </form>
  );
}
