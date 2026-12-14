import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { creditsToCents } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { PageHeader } from '@videdoo/ui/patterns';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode } from '~/lib/errors';
import { AdminTable } from '~/components/admin-table';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/admin/ledger')({
  staticData: { layout: 'wide' },
  validateSearch: (search: Record<string, unknown>): { q?: string; account?: string } => ({
    q: typeof search['q'] === 'string' && search['q'] ? search['q'] : undefined,
    account:
      typeof search['account'] === 'string' && search['account'] ? search['account'] : undefined,
  }),
  component: AdminLedger,
});

function AdminLedger() {
  const { t } = useTranslation('common');
  const { q, account } = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const [text, setText] = useState(q ?? '');
  const results = useQuery(api.adminLedger.lookup, q ? { text: q } : 'skip');
  const books = useQuery(api.adminLedger.verify);
  return (
    <>
      <PageHeader title={t('adminLedger.title')} subtitle={t('adminLedger.intro')} />
      <p
        className="text-sm"
        data-testid="books-status"
        data-ok={books?.ok === undefined ? undefined : String(books.ok)}
      >
        {books === undefined
          ? t('auth.loading')
          : books.ok
            ? t('adminLedger.booksOk')
            : t('adminLedger.booksBroken')}
      </p>
      <form
        className="flex max-w-xl items-end gap-2"
        onSubmit={(event) => {
          event.preventDefault();
          void navigate({ search: { q: text.trim() || undefined, account: undefined } });
        }}
      >
        <Field className="flex-1">
          <FieldLabel htmlFor="ledger-search">{t('adminLedger.search')}</FieldLabel>
          <Input
            id="ledger-search"
            value={text}
            onChange={(event) => setText(event.target.value)}
            data-testid="ledger-search"
          />
          <FieldDescription>{t('adminLedger.searchHint')}</FieldDescription>
        </Field>
        <Button type="submit">{t('adminLedger.searchButton')}</Button>
      </form>
      {q && results !== undefined && results.length === 0 ? (
        <p data-testid="ledger-empty">{t('adminLedger.noResults')}</p>
      ) : null}
      {results && results.length > 0 ? (
        <ul className="flex flex-col gap-2" data-testid="ledger-results">
          {results.map((row) => (
            <li key={row.key}>
              <Button
                variant={row.key === account ? 'default' : 'outline'}
                className="h-auto w-full justify-between whitespace-normal py-2 text-left"
                aria-pressed={row.key === account}
                onClick={() => void navigate({ search: { q, account: row.key } })}
                data-testid="ledger-result"
              >
                <span className="flex flex-col">
                  <span className="break-all">{row.key}</span>
                  {row.ownerName ? <span className="text-xs">{row.ownerName}</span> : null}
                </span>
                <Balance cents={row.balanceCents} />
              </Button>
            </li>
          ))}
        </ul>
      ) : null}
      {account ? <AccountDetail accountKey={account} /> : null}
    </>
  );
}

function Balance({ cents }: { cents: number }) {
  const money = useMoney();
  return (
    <span className="tabular-nums">
      {cents < 0 ? '−' : ''}
      {money.credits(Math.abs(cents))}
    </span>
  );
}

function AccountDetail({ accountKey }: { accountKey: string }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const detail = useQuery(api.adminLedger.account, { key: accountKey });
  if (detail === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  if (detail === null) return <p>{t('adminLedger.noAccount')}</p>;
  const wallet = detail.kind === 'student_wallet' || detail.kind === 'teacher_wallet';
  return (
    <Card data-testid="ledger-account">
      <CardHeader>
        <CardTitle>
          <h2 className="break-all">{detail.key}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-lg font-semibold" data-testid="ledger-balance">
          <Balance cents={detail.balanceCents} />
        </p>
        {wallet ? <AdjustForm accountKey={detail.key} /> : null}
        <h3 className="font-medium">{t('adminLedger.movements')}</h3>
        {detail.movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('adminLedger.noMovements')}</p>
        ) : (
          <AdminTable caption={t('adminLedger.movements')} data-testid="ledger-movements">
            <thead>
              <tr>
                <th scope="col">{t('adminLedger.columns.when')}</th>
                <th scope="col">{t('adminLedger.columns.type')}</th>
                <th scope="col" className="text-right">
                  {t('adminLedger.columns.amount')}
                </th>
              </tr>
            </thead>
            <tbody>
              {detail.movements.map((movement) => (
                <tr key={movement.id} data-type={movement.type ?? undefined}>
                  <td className="whitespace-nowrap text-muted-foreground">
                    {money.dateTime(movement.createdAt)}
                  </td>
                  <td>
                    {movement.type
                      ? t(`wallet.types.${movement.type}`, { defaultValue: movement.type })
                      : '—'}
                    {movement.reason ? (
                      <span className="block text-muted-foreground">
                        {movement.reason}
                        {movement.actorName ? ` (${movement.actorName})` : ''}
                      </span>
                    ) : null}
                  </td>
                  <td className="text-right tabular-nums">
                    {movement.amountCents > 0 ? '+' : '−'}
                    {money.credits(Math.abs(movement.amountCents))}
                  </td>
                </tr>
              ))}
            </tbody>
          </AdminTable>
        )}
      </CardContent>
    </Card>
  );
}

function AdjustForm({ accountKey }: { accountKey: string }) {
  const { t } = useTranslation('common');
  const adjust = useMutation(api.adminLedger.adjust);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const schema = useMemo(
    () =>
      z.object({
        credits: z.preprocess(
          (value) => (value === '' || value === undefined ? undefined : Number(value)),
          z.number({ message: 'required' }).refine((n) => n !== 0, 'required'),
        ),
        reason: z.string().trim().min(5, 'reason').max(300),
      }),
    [],
  );
  const {
    register,
    handleSubmit,
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { credits: '', reason: '' },
  });
  return (
    <form
      className="flex max-w-md flex-col gap-3 rounded-md border p-3"
      data-testid="adjust-form"
      onSubmit={handleSubmit(async (values) => {
        setMessage(null);
        try {
          await adjust({
            accountKey,
            amountCents: Math.sign(values.credits) * creditsToCents(Math.abs(values.credits)),
            reason: values.reason,
            requestKey,
          });
          setRequestKey(crypto.randomUUID());
          reset({ credits: '', reason: '' });
          setMessage({ kind: 'ok', text: t('adminLedger.adjusted') });
        } catch (e) {
          const code = errorCode(e) ?? 'UNKNOWN';
          setMessage({
            kind: 'error',
            text: t(`adminLedger.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }),
          });
        }
      })}
    >
      <h3 className="font-medium">{t('adminLedger.adjustTitle')}</h3>
      <Field data-invalid={errors.credits ? true : undefined}>
        <FieldLabel htmlFor="adjust-credits">{t('adminLedger.adjustAmount')}</FieldLabel>
        <Input
          id="adjust-credits"
          type="number"
          step="0.01"
          aria-invalid={errors.credits ? true : undefined}
          {...register('credits')}
        />
        <FieldDescription>{t('adminLedger.adjustHint')}</FieldDescription>
        {errors.credits ? <FieldError>{t('adminLedger.errors.INVALID_AMOUNT')}</FieldError> : null}
      </Field>
      <Field data-invalid={errors.reason ? true : undefined}>
        <FieldLabel htmlFor="adjust-reason">{t('adminLedger.adjustReason')}</FieldLabel>
        <Input
          id="adjust-reason"
          maxLength={300}
          aria-invalid={errors.reason ? true : undefined}
          {...register('reason')}
        />
        {errors.reason ? <FieldError>{t('adminLedger.errors.REASON_REQUIRED')}</FieldError> : null}
      </Field>
      {message ? (
        <p
          className={message.kind === 'error' ? 'text-sm text-destructive' : 'text-sm'}
          role={message.kind === 'error' ? 'alert' : 'status'}
          data-testid="adjust-message"
        >
          {message.text}
        </p>
      ) : null}
      <div>
        <Button type="submit" disabled={isSubmitting} data-testid="adjust-submit">
          {t('adminLedger.adjustSubmit')}
        </Button>
      </div>
    </form>
  );
}
