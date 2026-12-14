import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { WalletIcon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { centsToCredits, creditsToCents } from '@videdoo/shared';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Button } from '@videdoo/ui/components/ui/button';
import { Field, FieldDescription, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import {
  ConfirmDialog,
  FilterChips,
  Loadable,
  PageHeader,
  SectionCard,
  SkeletonCard,
  SkeletonStatTile,
  StatTile,
  StatusBadge,
  SuccessCheck,
} from '@videdoo/ui/patterns';
import { RecordingBanner } from '~/components/recording-banner';
import { errorCode } from '~/lib/errors';
import { MOVEMENT_GROUPS, movementsInGroup, type MovementGroup } from '~/lib/earnings-movements';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/teach/earnings')({
  component: Earnings,
  staticData: { layout: 'dashboard' },
});

type Earnings = NonNullable<ReturnType<typeof useQuery<typeof api.payouts.mine>>>;

/** The teacher's money (spec §9.7): the four figures, the payout history and the wallet movements. */
function Earnings() {
  const { t } = useTranslation('common');
  const earnings = useQuery(api.payouts.mine);

  return (
    <PageLayout
      layout="dashboard"
      rail={
        <Loadable loading={earnings === undefined} skeleton={<SkeletonCard rows={3} />}>
          {earnings ? <RequestPayout earnings={earnings} /> : null}
        </Loadable>
      }
    >
      <PageHeader title={t('earnings.title')} subtitle={t('earnings.intro')} />
      <RecordingBanner />
      <Loadable
        loading={earnings === undefined}
        skeleton={
          <div className="flex flex-col gap-4">
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              {[0, 1, 2, 3].map((index) => (
                <SkeletonStatTile key={index} />
              ))}
            </div>
            <SkeletonCard rows={4} />
            <SkeletonCard rows={4} />
          </div>
        }
        className="flex flex-col gap-4"
      >
        {earnings ? <EarningsBody earnings={earnings} /> : null}
      </Loadable>
    </PageLayout>
  );
}

function EarningsBody({ earnings }: { earnings: Earnings }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const [group, setGroup] = useState<MovementGroup | undefined>();
  const movements = movementsInGroup(earnings.movements, group);

  return (
    <>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="earnings-summary">
        {(
          [
            ['balance', earnings.balanceCents, 'success'],
            ['heldBack', earnings.heldBackCents, undefined],
            [
              'requested',
              earnings.requestedCents,
              earnings.requestedCents > 0 ? 'warning' : undefined,
            ],
            ['paid', earnings.paidCents, undefined],
          ] as const
        ).map(([key, cents, tone]) => (
          <div key={key} data-testid={`earnings-${key}`} className="contents">
            <StatTile
              label={t(`earnings.${key}`)}
              value={cents}
              format={(value) => money.credits(value)}
              sub={t(`earnings.${key}Hint`)}
              tone={tone}
            />
          </div>
        ))}
      </div>

      <SectionCard title={t('earnings.payoutsTitle')}>
        {earnings.payouts.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="no-payouts">
            {t('earnings.noPayouts')}
          </p>
        ) : (
          <Stagger as="ul" className="flex flex-col divide-y" data-testid="payout-list">
            {earnings.payouts.map((payout) => (
              <StaggerItem key={payout.id} as="li">
                <div
                  className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0"
                  data-testid="payout-row"
                  data-status={payout.status}
                >
                  <span className="flex flex-col">
                    <span className="font-medium tabular-nums">
                      {money.credits(payout.amountCents)}
                    </span>
                    <span className="text-small text-muted-foreground">
                      {money.dateTime(payout.requestedAt)}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    {payout.rejectReason ? (
                      <span className="text-small text-muted-foreground">
                        {payout.rejectReason}
                      </span>
                    ) : null}
                    <StatusBadge
                      kind="payout"
                      status={payout.status}
                      label={t(`earnings.status.${payout.status}`)}
                    />
                  </span>
                </div>
              </StaggerItem>
            ))}
          </Stagger>
        )}
      </SectionCard>

      <SectionCard
        title={t('earnings.movementsTitle')}
        action={
          earnings.movements.length > 0 ? (
            <FilterChips
              label={t('earnings.filterLabel')}
              multiple={false}
              value={group ? [group] : []}
              onValueChange={(next) => setGroup(next[0] as MovementGroup | undefined)}
              options={MOVEMENT_GROUPS.map((value) => ({
                value,
                label: t(`earnings.groups.${value}`),
              }))}
            />
          ) : undefined
        }
      >
        {earnings.movements.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('earnings.noMovements')}</p>
        ) : movements.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="movements-none">
            {t('earnings.noMovementsInGroup')}
          </p>
        ) : (
          <table className="w-full text-sm" data-testid="movement-list">
            <caption className="sr-only">{t('earnings.movementsTitle')}</caption>
            <thead>
              <tr className="border-b text-left text-small text-muted-foreground">
                <th scope="col" className="py-2 pr-3 font-medium">
                  {t('earnings.columns.type')}
                </th>
                <th scope="col" className="hidden py-2 pr-3 font-medium sm:table-cell">
                  {t('earnings.columns.date')}
                </th>
                <th scope="col" className="py-2 text-right font-medium">
                  {t('earnings.columns.amount')}
                </th>
              </tr>
            </thead>
            <tbody className="divide-y">
              {movements.map((movement) => (
                <tr key={movement.id}>
                  <td className="py-2.5 pr-3">
                    {t(`wallet.types.${movement.type}`, { defaultValue: movement.type })}
                    <span className="block text-small text-muted-foreground sm:hidden">
                      {money.dateTime(movement.createdAt)}
                    </span>
                  </td>
                  <td className="hidden py-2.5 pr-3 text-muted-foreground tabular-nums sm:table-cell">
                    {money.dateTime(movement.createdAt)}
                  </td>
                  <td className="py-2.5 text-right font-medium tabular-nums">
                    {movement.amountCents > 0 ? '+' : '−'}
                    {money.credits(Math.abs(movement.amountCents))}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </SectionCard>
    </>
  );
}

/**
 * The payout card in the rail: the amount (the whole balance to begin with), a confirmation that
 * states it, then the success check. The minimum, the whole-credit rule and the request itself are
 * the server's, unchanged.
 */
function RequestPayout({ earnings }: { earnings: Earnings }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const request = useMutation(api.payouts.request);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const [asking, setAsking] = useState<number | null>(null);

  const minCredits = centsToCredits(earnings.minCents);
  const maxCredits = Math.floor(centsToCredits(earnings.balanceCents));
  const canRequest = earnings.balanceCents >= earnings.minCents;
  const schema = useMemo(
    () =>
      z.object({
        credits: z.preprocess(
          (value) => (value === '' || value === undefined ? undefined : Number(value)),
          z
            .number({ message: 'required' })
            .int('whole')
            .min(minCredits, 'min')
            .max(Math.max(maxCredits, minCredits), 'max'),
        ),
      }),
    [minCredits, maxCredits],
  );
  const {
    register,
    handleSubmit,
    formState: { errors },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    // Follows the balance: it is the whole available amount until the teacher types another.
    values: { credits: canRequest ? maxCredits : '' },
  });

  const errorText = errors.credits
    ? t(
        `earnings.errors.${errors.credits.message === 'min' || errors.credits.message === 'max' || errors.credits.message === 'whole' ? errors.credits.message : 'required'}`,
        { min: minCredits, max: maxCredits },
      )
    : null;

  return (
    <SectionCard title={t('earnings.requestTitle')} description={t('earnings.railNote')}>
      <form
        className="flex flex-col gap-3"
        data-testid="payout-form"
        noValidate
        onSubmit={handleSubmit((values) => {
          setMessage(null);
          setAsking(values.credits);
        })}
      >
        <Field data-invalid={errors.credits ? true : undefined}>
          <FieldLabel htmlFor="payout-credits">{t('earnings.amount')}</FieldLabel>
          <Input
            id="payout-credits"
            type="number"
            inputMode="numeric"
            min={minCredits}
            max={maxCredits}
            disabled={!canRequest}
            aria-invalid={errors.credits ? true : undefined}
            aria-describedby="payout-credits-hint"
            {...register('credits')}
          />
          <FieldDescription id="payout-credits-hint">
            {canRequest
              ? t('earnings.amountHint', { min: minCredits, max: maxCredits })
              : t('earnings.belowMinimum', {
                  min: minCredits,
                  balance: money.credits(earnings.balanceCents),
                })}
          </FieldDescription>
          {errorText ? <FieldError>{errorText}</FieldError> : null}
        </Field>
        {message ? (
          <div
            className="flex items-start gap-3"
            role={message.kind === 'error' ? 'alert' : 'status'}
            data-testid="payout-message"
          >
            {message.kind === 'ok' ? <SuccessCheck className="size-10 shrink-0" /> : null}
            <p className={message.kind === 'error' ? 'text-sm text-destructive' : 'text-sm'}>
              {message.text}
            </p>
          </div>
        ) : null}
        <Button type="submit" variant="brand" disabled={!canRequest} data-testid="payout-submit">
          <WalletIcon aria-hidden="true" data-icon="inline-start" />
          {t('earnings.submit')}
        </Button>
      </form>
      <ConfirmDialog
        open={asking !== null}
        onOpenChange={(open) => (open ? undefined : setAsking(null))}
        tone="brand"
        title={t('earnings.confirmTitle', { amount: money.credits(creditsToCents(asking ?? 0)) })}
        description={t('earnings.confirmBody', {
          amount: money.credits(creditsToCents(asking ?? 0)),
        })}
        confirmLabel={t('earnings.submit')}
        confirmTestId="payout-request-confirm"
        onConfirm={async () => {
          if (asking === null) return;
          try {
            await request({ amountCents: creditsToCents(asking), requestKey });
          } catch (e) {
            const code = errorCode(e) ?? 'UNKNOWN';
            setAsking(null);
            setMessage({
              kind: 'error',
              text: t(`earnings.errors.${code}`, {
                defaultValue: t('lessons.errors.UNKNOWN'),
                min: minCredits,
              }),
            });
            return;
          }
          setRequestKey(crypto.randomUUID());
          setMessage({ kind: 'ok', text: t('earnings.requestSent') });
        }}
      />
    </SectionCard>
  );
}
