import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useMemo, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { centsToCredits, creditsToCents } from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/teach/earnings')({ component: Earnings });

type Earnings = NonNullable<ReturnType<typeof useQuery<typeof api.payouts.mine>>>;

function Earnings() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const earnings = useQuery(api.payouts.mine);
  if (earnings === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('earnings.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('earnings.intro')}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4" data-testid="earnings-summary">
        {(
          [
            ['balance', earnings.balanceCents],
            ['heldBack', earnings.heldBackCents],
            ['requested', earnings.requestedCents],
            ['paid', earnings.paidCents],
          ] as const
        ).map(([key, cents]) => (
          <Card key={key}>
            <CardContent className="flex flex-col gap-1">
              <p className="text-sm text-muted-foreground">{t(`earnings.${key}`)}</p>
              <p className="text-xl font-semibold tabular-nums" data-testid={`earnings-${key}`}>
                {money.credits(cents)}
              </p>
              <p className="text-xs text-muted-foreground">{t(`earnings.${key}Hint`)}</p>
            </CardContent>
          </Card>
        ))}
      </div>
      <RequestPayout earnings={earnings} />
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('earnings.payoutsTitle')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {earnings.payouts.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="no-payouts">
              {t('earnings.noPayouts')}
            </p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="payout-list">
              {earnings.payouts.map((payout) => (
                <li
                  key={payout.id}
                  className="flex flex-wrap items-center justify-between gap-2 text-sm"
                  data-testid="payout-row"
                  data-status={payout.status}
                >
                  <span>
                    {money.dateTime(payout.requestedAt)} · {money.credits(payout.amountCents)}
                  </span>
                  <span className="flex items-center gap-2">
                    {payout.rejectReason ? (
                      <span className="text-muted-foreground">{payout.rejectReason}</span>
                    ) : null}
                    <Badge variant={payout.status === 'paid' ? 'default' : 'secondary'}>
                      {t(`earnings.status.${payout.status}`)}
                    </Badge>
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('earnings.movementsTitle')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {earnings.movements.length === 0 ? (
            <p className="text-sm text-muted-foreground">{t('earnings.noMovements')}</p>
          ) : (
            <ul className="flex flex-col gap-2" data-testid="movement-list">
              {earnings.movements.map((movement) => (
                <li key={movement.id} className="flex items-center justify-between gap-2 text-sm">
                  <span>
                    {t(`wallet.types.${movement.type}`, { defaultValue: movement.type })}{' '}
                    <span className="text-muted-foreground">
                      · {money.dateTime(movement.createdAt)}
                    </span>
                  </span>
                  <span className="tabular-nums">
                    {movement.amountCents > 0 ? '+' : '−'}
                    {money.credits(movement.amountCents)}
                  </span>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </>
  );
}

function RequestPayout({ earnings }: { earnings: Earnings }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const request = useMutation(api.payouts.request);
  const [requestKey, setRequestKey] = useState(() => crypto.randomUUID());
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const minCredits = centsToCredits(earnings.minCents);
  const maxCredits = Math.floor(centsToCredits(earnings.balanceCents));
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
    reset,
    formState: { errors, isSubmitting },
  } = useForm<z.input<typeof schema>, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { credits: '' },
  });

  const canRequest = earnings.balanceCents >= earnings.minCents;
  const errorText = errors.credits
    ? t(
        `earnings.errors.${errors.credits.message === 'min' || errors.credits.message === 'max' || errors.credits.message === 'whole' ? errors.credits.message : 'required'}`,
        {
          min: minCredits,
          max: maxCredits,
        },
      )
    : null;

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('earnings.requestTitle')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          className="flex max-w-sm flex-col gap-3"
          data-testid="payout-form"
          noValidate
          onSubmit={handleSubmit(async (values) => {
            setMessage(null);
            try {
              await request({ amountCents: creditsToCents(values.credits), requestKey });
              setRequestKey(crypto.randomUUID());
              reset({ credits: '' });
              setMessage({ kind: 'ok', text: t('earnings.requestSent') });
            } catch (e) {
              const code = errorCode(e) ?? 'UNKNOWN';
              setMessage({
                kind: 'error',
                text: t(`earnings.errors.${code}`, {
                  defaultValue: t('lessons.errors.UNKNOWN'),
                  min: minCredits,
                }),
              });
            }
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
            <p
              className={message.kind === 'error' ? 'text-sm text-destructive' : 'text-sm'}
              role={message.kind === 'error' ? 'alert' : 'status'}
              data-testid="payout-message"
            >
              {message.text}
            </p>
          ) : null}
          <div>
            <Button
              type="submit"
              disabled={!canRequest || isSubmitting}
              data-testid="payout-submit"
            >
              {t('earnings.submit')}
            </Button>
          </div>
        </form>
      </CardContent>
    </Card>
  );
}
