import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { LESSON_STATUSES, type LessonStatus } from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { PageHeader } from '@videdoo/ui/patterns';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { AdminTable, DensityToggle } from '~/components/admin-table';
import { OptionSelect } from '~/components/option-select';
import { useMoney } from '~/lib/use-money';

type StatusFilter = LessonStatus | 'all';

export const Route = createFileRoute('/admin/lessons')({
  staticData: { layout: 'wide' },
  validateSearch: (
    search: Record<string, unknown>,
  ): { status: StatusFilter; q?: string; lesson?: string } => ({
    status: LESSON_STATUSES.find((s) => s === search['status']) ?? 'all',
    q: typeof search['q'] === 'string' && search['q'] ? search['q'] : undefined,
    lesson: typeof search['lesson'] === 'string' && search['lesson'] ? search['lesson'] : undefined,
  }),
  component: AdminLessons,
});

function AdminLessons() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { status, q, lesson } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [text, setText] = useState(q ?? '');
  const rows = useQuery(api.adminLessons.search, {
    ...(status === 'all' ? {} : { status }),
    ...(q ? { text: q } : {}),
  });
  const options = [
    { value: 'all' as const, label: t('adminLessons.allStatuses') },
    ...LESSON_STATUSES.map((value) => ({ value, label: t(`lessons.status.${value}`) })),
  ];
  return (
    <>
      <PageHeader title={t('adminLessons.title')} subtitle={t('adminLessons.intro')} />
      <form
        className="flex flex-wrap items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void navigate({ search: { status, q: text.trim() || undefined, lesson } });
        }}
      >
        <Field className="w-56">
          <FieldLabel htmlFor="lesson-status">{t('adminLessons.status')}</FieldLabel>
          <OptionSelect
            id="lesson-status"
            value={status}
            options={options}
            onChange={(next) => void navigate({ search: { status: next, q, lesson } })}
          />
        </Field>
        <Field className="w-64">
          <FieldLabel htmlFor="lesson-text">{t('adminLessons.person')}</FieldLabel>
          <Input id="lesson-text" value={text} onChange={(event) => setText(event.target.value)} />
        </Field>
        <Button type="submit">{t('adminLedger.searchButton')}</Button>
        <DensityToggle />
      </form>
      {rows === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : rows.length === 0 ? (
        <p data-testid="lessons-empty">{t('adminLessons.empty')}</p>
      ) : (
        <AdminTable caption={t('adminLessons.title')} data-testid="admin-lessons">
          <thead>
            <tr>
              <th scope="col">{t('adminLessons.columns.lesson')}</th>
              <th scope="col">{t('adminLessons.columns.when')}</th>
              <th scope="col" className="text-right">
                {t('adminLessons.columns.price')}
              </th>
              <th scope="col">{t('adminLessons.columns.status')}</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((row) => (
              <tr
                key={row.id}
                data-selected={row.id === lesson || undefined}
                className="data-[selected]:bg-muted"
              >
                <td>
                  <Button
                    variant={row.id === lesson ? 'default' : 'ghost'}
                    size="sm"
                    className="h-auto whitespace-normal py-1 text-left"
                    aria-pressed={row.id === lesson}
                    onClick={() => void navigate({ search: { status, q, lesson: row.id } })}
                    data-testid="admin-lesson-row"
                  >
                    {row.teacherName} · {row.studentName}
                  </Button>
                </td>
                <td className="whitespace-nowrap text-muted-foreground">
                  {money.dateTime(row.startsAt)}
                </td>
                <td className="text-right tabular-nums">{money.credits(row.priceCents)}</td>
                <td>
                  <Badge variant="secondary">{t(`lessons.status.${row.status}`)}</Badge>
                </td>
              </tr>
            ))}
          </tbody>
        </AdminTable>
      )}
      {lesson ? <LessonDetail lessonId={lesson} /> : null}
    </>
  );
}

function LessonDetail({ lessonId }: { lessonId: string }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const detail = useQuery(api.adminLessons.detail, { lessonId });
  if (detail === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  if (detail === null) return <p>{t('adminLessons.notFound')}</p>;
  const minutes = (ms: number) => Math.round(ms / 60_000);
  return (
    <Card data-testid="lesson-detail">
      <CardHeader>
        <CardTitle>
          <h2>
            {detail.teacherName} · {detail.studentName}
          </h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4 text-sm">
        <dl className="grid gap-2 sm:grid-cols-2">
          {(
            [
              ['status', t(`lessons.status.${detail.status}`)],
              ['startsAt', money.dateTime(detail.startsAt)],
              ['price', money.credits(detail.priceCents)],
              ['commission', `${detail.commissionRateBp / 100}%`],
              [
                'verified',
                detail.verified === null
                  ? '—'
                  : t(detail.verified ? 'adminLessons.yes' : 'adminLessons.no'),
              ],
              [
                'attendance',
                t('adminLessons.attendanceValue', {
                  teacher: minutes(detail.attendance.teacherMs),
                  student: minutes(detail.attendance.studentMs),
                  both: minutes(detail.attendance.bothMs),
                }),
              ],
              ['escrow', money.credits(detail.escrowCents)],
              ['holdback', money.credits(detail.holdbackCents)],
              [
                'recording',
                detail.recording
                  ? `${detail.recording.status}${detail.recording.late ? ` (${t('adminLessons.late')})` : ''}`
                  : '—',
              ],
              ['issue', detail.issueStatus ?? '—'],
            ] as const
          ).map(([key, value]) => (
            <div key={key} className="flex gap-2">
              <dt className="text-muted-foreground">{t(`adminLessons.fields.${key}`)}</dt>
              <dd data-testid={`lesson-${key}`}>{value}</dd>
            </div>
          ))}
        </dl>
        <section aria-labelledby="lesson-money">
          <h3 id="lesson-money" className="mb-1 font-medium">
            {t('adminLessons.money')}
          </h3>
          {detail.money.length === 0 ? (
            <p className="text-muted-foreground">{t('adminLessons.noMoney')}</p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="lesson-money">
              {detail.money.map((transaction) => (
                <li key={transaction.id}>
                  <p>
                    {t(`wallet.types.${transaction.type}`, { defaultValue: transaction.type })}
                    <span className="text-muted-foreground">
                      {' '}
                      · {money.dateTime(transaction.createdAt)}
                    </span>
                  </p>
                  <ul className="ml-4 text-xs text-muted-foreground">
                    {transaction.entries.map((entry) => (
                      <li key={`${transaction.id}-${entry.accountKey}`} className="break-all">
                        {entry.accountKey}: {entry.amountCents > 0 ? '+' : '−'}
                        {money.credits(Math.abs(entry.amountCents))}
                      </li>
                    ))}
                  </ul>
                </li>
              ))}
            </ul>
          )}
        </section>
        <section aria-labelledby="lesson-events">
          <h3 id="lesson-events" className="mb-1 font-medium">
            {t('adminLessons.events')}
          </h3>
          <ul className="flex flex-col gap-1 text-muted-foreground">
            {detail.events.map((event, index) => (
              <li key={`${event.at}-${index}`}>
                {money.dateTime(event.at)} · {event.who} · {event.type}
              </li>
            ))}
          </ul>
        </section>
        <section aria-labelledby="lesson-chat">
          <h3 id="lesson-chat" className="mb-1 font-medium">
            {t('adminLessons.chat')}
          </h3>
          {detail.chat.length === 0 ? (
            <p className="text-muted-foreground">{t('adminLessons.noChat')}</p>
          ) : (
            <ul className="flex flex-col gap-1">
              {detail.chat.map((message, index) => (
                <li key={`${message.at}-${index}`}>
                  <span className="text-muted-foreground">{message.who}:</span> {message.text}
                </li>
              ))}
            </ul>
          )}
        </section>
      </CardContent>
    </Card>
  );
}
