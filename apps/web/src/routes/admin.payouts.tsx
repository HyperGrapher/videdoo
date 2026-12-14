import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { cn } from '@videdoo/ui/lib/utils';
import { PageHeader } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

const TABS = ['requested', 'paid', 'rejected'] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute('/admin/payouts')({
  staticData: { layout: 'wide' },
  validateSearch: (search: Record<string, unknown>): { status: Tab } => ({
    status: TABS.find((tab) => tab === search['status']) ?? 'requested',
  }),
  component: AdminPayouts,
});

function AdminPayouts() {
  const { t } = useTranslation('common');
  const { status } = Route.useSearch();
  const payouts = useQuery(api.payouts.adminList, { status });
  return (
    <>
      <PageHeader title={t('adminPayouts.title')} subtitle={t('adminPayouts.intro')} />
      <nav aria-label={t('adminPayouts.title')} className="flex gap-2">
        {TABS.map((tab) => (
          <RouterLink
            key={tab}
            href={`/admin/payouts?status=${tab}`}
            aria-current={tab === status ? 'page' : undefined}
            className={cn(buttonVariants({ variant: tab === status ? 'default' : 'outline' }))}
          >
            {t(`adminPayouts.tabs.${tab}`)}
          </RouterLink>
        ))}
      </nav>
      {payouts === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : payouts.length === 0 ? (
        <p data-testid="payouts-empty">{t('adminPayouts.empty')}</p>
      ) : (
        <ul className="flex flex-col gap-3" data-testid="admin-payouts">
          {payouts.map((payout) => (
            <li key={payout.id}>
              <PayoutCard payout={payout} />
            </li>
          ))}
        </ul>
      )}
    </>
  );
}

type AdminPayout = NonNullable<ReturnType<typeof useQuery<typeof api.payouts.adminList>>>[number];

function PayoutCard({ payout }: { payout: AdminPayout }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const markPaid = useMutation(api.payouts.markPaid);
  const reject = useMutation(api.payouts.reject);
  const [mode, setMode] = useState<'idle' | 'paid' | 'reject'>('idle');
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const id = payout.id as Id<'payouts'>;

  const run = async (action: () => Promise<unknown>) => {
    setBusy(true);
    setError(null);
    try {
      await action();
    } catch (e) {
      const code = errorCode(e) ?? 'UNKNOWN';
      setError(t(`adminPayouts.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Card data-testid="admin-payout" data-status={payout.status}>
      <CardContent className="flex flex-col gap-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-col">
            <h2 className="font-medium">{payout.teacherName}</h2>
            <p className="text-sm text-muted-foreground">{payout.teacherEmail}</p>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-lg font-semibold tabular-nums">
              {money.credits(payout.amountCents)}
            </span>
            <Badge variant="secondary">{t(`earnings.status.${payout.status}`)}</Badge>
          </div>
        </div>
        <p className="text-sm text-muted-foreground">
          {t('adminPayouts.requestedAt', { time: money.dateTime(payout.requestedAt) })}
          {payout.paidAt
            ? ` · ${t('adminPayouts.paidAt', { time: money.dateTime(payout.paidAt) })}`
            : ''}
          {payout.externalRef ? ` · ${payout.externalRef}` : ''}
          {payout.rejectReason ? ` · ${payout.rejectReason}` : ''}
        </p>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {error}
          </p>
        ) : null}
        {payout.status === 'requested' && mode === 'idle' ? (
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setMode('paid')} data-testid="mark-paid">
              {t('adminPayouts.markPaid')}
            </Button>
            <Button
              size="sm"
              variant="outline"
              onClick={() => setMode('reject')}
              data-testid="reject"
            >
              {t('adminPayouts.reject')}
            </Button>
          </div>
        ) : null}
        {mode !== 'idle' ? (
          <form
            className="flex max-w-md flex-col gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              void run(async () => {
                if (mode === 'paid') await markPaid({ payoutId: id, externalRef: text });
                else await reject({ payoutId: id, reason: text });
              });
            }}
          >
            <Field>
              <FieldLabel htmlFor={`payout-${payout.id}-text`}>
                {t(mode === 'paid' ? 'adminPayouts.reference' : 'adminPayouts.reason')}
              </FieldLabel>
              <Input
                id={`payout-${payout.id}-text`}
                value={text}
                onChange={(event) => setText(event.target.value)}
                maxLength={mode === 'paid' ? 100 : 300}
                required={mode === 'reject'}
              />
            </Field>
            <div className="flex gap-2">
              <Button
                size="sm"
                type="submit"
                disabled={busy}
                variant={mode === 'reject' ? 'destructive' : 'default'}
                data-testid="payout-confirm"
              >
                {t(mode === 'paid' ? 'adminPayouts.confirmPaid' : 'adminPayouts.confirmReject')}
              </Button>
              <Button size="sm" type="button" variant="outline" onClick={() => setMode('idle')}>
                {t('adminPayouts.cancel')}
              </Button>
            </div>
          </form>
        ) : null}
      </CardContent>
    </Card>
  );
}
