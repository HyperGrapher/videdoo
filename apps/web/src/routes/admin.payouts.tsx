import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { cn } from '@videdoo/ui/lib/utils';
import { ConfirmDialog, PageHeader } from '@videdoo/ui/patterns';
import {
  AdminTable,
  DensityToggle,
  SortableTh,
  TableSearch,
  matchesQuery,
  useTableSort,
} from '~/components/admin-table';
import { RouterLink } from '~/components/router-link';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

const TABS = ['requested', 'paid', 'rejected'] as const;
type Tab = (typeof TABS)[number];

export const Route = createFileRoute('/admin/payouts')({
  validateSearch: (search: Record<string, unknown>): { status: Tab } => ({
    status: TABS.find((tab) => tab === search['status']) ?? 'requested',
  }),
  component: AdminPayouts,
  staticData: { layout: 'wide' },
});

type AdminPayout = NonNullable<ReturnType<typeof useQuery<typeof api.payouts.adminList>>>[number];

function AdminPayouts() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { status } = Route.useSearch();
  const payouts = useQuery(api.payouts.adminList, { status });
  const [query, setQuery] = useState('');
  const [decision, setDecision] = useState<{ payout: AdminPayout; mode: 'paid' | 'reject' } | null>(
    null,
  );
  const rows = (payouts ?? []).filter((payout) =>
    matchesQuery(query, payout.teacherName, payout.teacherEmail),
  );
  const { sorted, sort, toggle } = useTableSort(
    rows,
    {
      teacher: (row) => row.teacherName,
      amount: (row) => row.amountCents,
      requested: (row) => row.requestedAt,
    },
    { column: 'requested', direction: 'asc' },
  );
  const waiting = payouts?.reduce((sum, payout) => sum + payout.amountCents, 0) ?? 0;

  return (
    <>
      <PageHeader
        title={t('adminPayouts.title')}
        subtitle={
          status === 'requested' && payouts && payouts.length > 0
            ? t('adminPayouts.pending', {
                count: payouts.length,
                amount: money.credits(waiting),
              })
            : t('adminPayouts.intro')
        }
        actions={<DensityToggle />}
      />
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
        <>
          <TableSearch value={query} onChange={setQuery} label={t('adminPayouts.search')} />
          {sorted.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('adminPayouts.noMatch')}</p>
          ) : (
            <AdminTable caption={t('adminPayouts.title')} data-testid="admin-payouts">
              <thead>
                <tr>
                  <SortableTh column="teacher" sort={sort} onToggle={toggle}>
                    {t('adminPayouts.columns.teacher')}
                  </SortableTh>
                  <SortableTh column="amount" sort={sort} onToggle={toggle} className="text-right">
                    {t('adminPayouts.columns.amount')}
                  </SortableTh>
                  <SortableTh column="requested" sort={sort} onToggle={toggle}>
                    {t('adminPayouts.columns.requested')}
                  </SortableTh>
                  <th scope="col">{t('adminPayouts.columns.details')}</th>
                  <th scope="col">{t('adminPayouts.columns.status')}</th>
                  <th scope="col" className="text-right">
                    {t('adminPayouts.columns.actions')}
                  </th>
                </tr>
              </thead>
              <tbody>
                {sorted.map((payout) => (
                  <tr key={payout.id} data-testid="admin-payout" data-status={payout.status}>
                    <td>
                      <span className="block font-medium">{payout.teacherName}</span>
                      <span className="block text-caption text-muted-foreground">
                        {payout.teacherEmail}
                      </span>
                    </td>
                    <td className="text-right font-medium tabular-nums">
                      {money.credits(payout.amountCents)}
                    </td>
                    <td className="whitespace-nowrap text-muted-foreground tabular-nums">
                      {money.dateTime(payout.requestedAt)}
                    </td>
                    <td className="text-muted-foreground">
                      {[
                        payout.paidAt
                          ? t('adminPayouts.paidAt', { time: money.dateTime(payout.paidAt) })
                          : null,
                        payout.externalRef,
                        payout.rejectReason,
                      ]
                        .filter(Boolean)
                        .join(' · ')}
                    </td>
                    <td>
                      <Badge variant="secondary">{t(`earnings.status.${payout.status}`)}</Badge>
                    </td>
                    <td className="text-right">
                      {payout.status === 'requested' ? (
                        <span className="inline-flex flex-wrap justify-end gap-2">
                          <Button
                            size="sm"
                            onClick={() => setDecision({ payout, mode: 'paid' })}
                            data-testid="mark-paid"
                          >
                            {t('adminPayouts.markPaid')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            onClick={() => setDecision({ payout, mode: 'reject' })}
                            data-testid="reject"
                          >
                            {t('adminPayouts.reject')}
                          </Button>
                        </span>
                      ) : null}
                    </td>
                  </tr>
                ))}
              </tbody>
            </AdminTable>
          )}
        </>
      )}
      {decision ? (
        <PayoutDialog
          key={`${decision.payout.id}-${decision.mode}`}
          payout={decision.payout}
          mode={decision.mode}
          onClose={() => setDecision(null)}
        />
      ) : null}
    </>
  );
}

/** Pay or reject one request: the amount and the teacher are in the title, as for any money move. */
function PayoutDialog({
  payout,
  mode,
  onClose,
}: {
  payout: AdminPayout;
  mode: 'paid' | 'reject';
  onClose: () => void;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const markPaid = useMutation(api.payouts.markPaid);
  const reject = useMutation(api.payouts.reject);
  const [text, setText] = useState('');
  const [error, setError] = useState<string | null>(null);
  const id = payout.id as Id<'payouts'>;
  const params = { amount: money.credits(payout.amountCents), teacher: payout.teacherName };

  return (
    <ConfirmDialog
      open
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={t(mode === 'paid' ? 'adminPayouts.payTitle' : 'adminPayouts.rejectTitle', params)}
      description={t(mode === 'paid' ? 'adminPayouts.payBody' : 'adminPayouts.rejectBody')}
      confirmLabel={t(mode === 'paid' ? 'adminPayouts.confirmPaid' : 'adminPayouts.confirmReject')}
      cancelLabel={t('adminPayouts.cancel')}
      tone={mode === 'paid' ? 'brand' : 'destructive'}
      confirmTestId="payout-confirm"
      onConfirm={async () => {
        setError(null);
        try {
          if (mode === 'reject' && text.trim() === '') {
            throw Object.assign(new Error('reason'), { data: { code: 'REASON_REQUIRED' } });
          }
          if (mode === 'paid') await markPaid({ payoutId: id, externalRef: text });
          else await reject({ payoutId: id, reason: text });
        } catch (failure) {
          const code = errorCode(failure) ?? 'UNKNOWN';
          setError(t(`adminPayouts.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }));
          // Stay open, with the reason shown.
          throw failure;
        }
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
          autoFocus={false}
        />
      </Field>
      {error ? (
        <p className="text-sm text-destructive" role="alert">
          {error}
        </p>
      ) : null}
    </ConfirmDialog>
  );
}
