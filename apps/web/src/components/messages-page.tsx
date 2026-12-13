import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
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
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { cn } from '@videdoo/ui/lib/utils';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';
import { useCurrentUser } from './current-user';
import { RouterLink } from './router-link';

type Area = 'app' | 'teach';

/** Conversations (plan/08 "Messaging"): the list, or one conversation when `conversationId` is set. */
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
  const shown = dualRole ? filterConversations(conversations ?? [], filter) : conversations;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('messages.title')}</h1>
      {conversations === undefined ? (
        <output className="text-sm text-muted-foreground">{t('messages.loading')}</output>
      ) : selected ? (
        <Thread area={area} conversation={selected} />
      ) : (
        <>
          {dualRole ? <RoleFilterChips value={filter} onChange={setFilter} /> : null}
          <ConversationList
            area={area}
            conversations={shown ?? []}
            filtered={dualRole && filter !== 'all' && conversations.length > 0}
          />
        </>
      )}
    </>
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

function ConversationList({
  area,
  conversations,
  filtered = false,
}: {
  area: Area;
  conversations: ConversationRow[];
  /** The list is empty because of the chips, not because there are no conversations. */
  filtered?: boolean;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  if (conversations.length === 0) {
    return (
      <Card>
        <CardContent data-testid="messages-empty" className="text-sm text-muted-foreground">
          {filtered ? t('messages.filter.empty') : t('messages.empty')}
        </CardContent>
      </Card>
    );
  }
  return (
    <ul
      aria-label={t('messages.list')}
      className="flex flex-col gap-2"
      data-testid="conversation-list"
    >
      {conversations.map((c) => (
        <li key={c._id}>
          <RouterLink
            href={`/${area}/messages?c=${c._id}`}
            className="flex flex-col gap-1 rounded-xl border bg-card p-4 outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            <span className="flex items-center justify-between gap-2">
              <span className={cn('font-medium', c.unread > 0 && 'font-semibold')}>
                {c.otherName}
              </span>
              <span className="text-xs text-muted-foreground">
                {c.lastMessage ? money.dateTime(c.lastMessageAt) : ''}
              </span>
            </span>
            <span className="truncate text-sm text-muted-foreground">
              {c.lastMessage
                ? `${c.lastMessage.mine ? t('messages.you') : ''}${c.lastMessage.body}`
                : t('messages.noMessages')}
            </span>
            {c.unread > 0 ? (
              <span className="text-xs font-medium text-brand-soft-foreground">
                {t('messages.unread', { count: c.unread })}
              </span>
            ) : null}
          </RouterLink>
        </li>
      ))}
    </ul>
  );
}

function Thread({ area, conversation }: { area: Area; conversation: ConversationRow }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const conversationId = conversation._id as Id<'conversations'>;
  const thread = useQuery(api.messages.thread, { conversationId });
  const markRead = useMutation(api.messages.markRead);
  const block = useMutation(api.messages.block);
  const unblock = useMutation(api.messages.unblock);
  const [reporting, setReporting] = useState<string | null>(null);
  const [reported, setReported] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  const unreadFromOther = thread?.messages.filter((m) => !m.mine && !m.read).length ?? 0;
  useEffect(() => {
    if (unreadFromOther > 0) void markRead({ conversationId });
  }, [unreadFromOther, conversationId, markRead]);
  const count = thread?.messages.length ?? 0;
  useEffect(() => {
    endRef.current?.scrollIntoView?.({ block: 'end' });
  }, [count]);

  if (thread === undefined) {
    return <output className="text-sm text-muted-foreground">{t('messages.loading')}</output>;
  }
  const blocked = thread.blockedByMe || thread.blockedMe;

  return (
    <Card data-testid="thread">
      <CardHeader>
        <CardTitle className="flex flex-wrap items-center justify-between gap-2">
          <h2>{t('messages.thread', { name: thread.otherName })}</h2>
          <span className="flex items-center gap-2">
            {thread.otherProfileId ? (
              <RouterLink
                href={`/teachers/${thread.otherProfileId}`}
                className="text-sm font-normal underline underline-offset-4"
              >
                {t('messages.profile')}
              </RouterLink>
            ) : null}
            <Button
              size="sm"
              variant="outline"
              onClick={() =>
                void (thread.blockedByMe
                  ? unblock({ userId: thread.otherUserId })
                  : block({ userId: thread.otherUserId }))
              }
            >
              {thread.blockedByMe ? t('messages.unblock') : t('messages.block')}
            </Button>
          </span>
        </CardTitle>
        <RouterLink
          href={`/${area}/messages`}
          className="text-sm text-muted-foreground underline underline-offset-4"
        >
          {t('messages.back')}
        </RouterLink>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        {!thread.contactAllowed ? (
          <p className="text-xs text-muted-foreground">{t('messages.contactNotice')}</p>
        ) : null}
        <div
          role="log"
          aria-label={t('messages.thread', { name: thread.otherName })}
          className="max-h-[28rem] min-h-24 overflow-y-auto"
        >
          <ol className="flex flex-col gap-3">
            {thread.messages.length === 0 ? (
              <li className="text-sm text-muted-foreground">{t('messages.noMessages')}</li>
            ) : null}
            {thread.messages.map((m) => (
              <li
                key={m._id}
                data-mine={m.mine}
                className={cn('flex flex-col gap-1', m.mine ? 'items-end' : 'items-start')}
              >
                <div
                  className={cn(
                    'max-w-[85%] rounded-2xl px-3 py-2 text-sm whitespace-pre-wrap',
                    m.mine ? 'bg-brand text-brand-foreground' : 'bg-muted text-foreground',
                  )}
                >
                  {m.body}
                </div>
                <div className="flex flex-wrap items-center gap-2 text-xs text-muted-foreground">
                  <span>
                    {m.mine ? `${t('messages.mine')} · ` : ''}
                    {money.dateTime(m.createdAt)}
                  </span>
                  {m.blockedContent ? <span>{t('messages.contactRemoved')}</span> : null}
                  {!m.mine ? (
                    reported === m._id ? (
                      <output>{t('messages.reported')}</output>
                    ) : (
                      <button
                        type="button"
                        className="underline underline-offset-4"
                        onClick={() => setReporting(reporting === m._id ? null : m._id)}
                      >
                        {t('messages.report')}
                      </button>
                    )
                  ) : null}
                </div>
                {reporting === m._id ? (
                  <ReportForm
                    messageId={m._id}
                    onDone={(sent) => {
                      setReporting(null);
                      if (sent) setReported(m._id);
                    }}
                  />
                ) : null}
              </li>
            ))}
          </ol>
          <div ref={endRef} />
        </div>
        {blocked ? (
          <p className="text-sm text-muted-foreground" data-testid="blocked-note">
            {thread.blockedByMe
              ? t('messages.blockedByMe', { name: thread.otherName })
              : t('messages.blockedMe', { name: thread.otherName })}
          </p>
        ) : (
          <Composer conversationId={conversationId} />
        )}
      </CardContent>
    </Card>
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
    <form noValidate className="flex flex-col gap-2" onSubmit={submit}>
      <Field data-invalid={Boolean(formState.errors.body)}>
        <FieldLabel htmlFor="message-body" className="sr-only">
          {t('messages.composerLabel')}
        </FieldLabel>
        <Textarea
          id="message-body"
          rows={3}
          maxLength={MESSAGE_MAX_CHARS}
          aria-invalid={Boolean(formState.errors.body)}
          {...register('body')}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
              event.preventDefault();
              void submit();
            }
          }}
        />
        {formState.errors.body ? (
          <FieldError>{t('messages.errors.INVALID_MESSAGE')}</FieldError>
        ) : null}
      </Field>
      <div className="flex items-center justify-between gap-3">
        <span className="text-xs text-muted-foreground">
          {t('messages.charCount', { count: length, max: MESSAGE_MAX_CHARS })}
        </span>
        <Button type="submit" disabled={formState.isSubmitting}>
          {formState.isSubmitting ? t('messages.sending') : t('messages.send')}
        </Button>
      </div>
      <output className="text-sm text-muted-foreground" data-testid="composer-status">
        {notice}
      </output>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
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
      className="flex w-full max-w-[85%] flex-col gap-2 rounded-xl border bg-card p-3"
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
