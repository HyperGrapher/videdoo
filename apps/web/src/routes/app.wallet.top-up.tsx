import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ConvexError } from 'convex/values';
import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { topUpRequestSchema, type TopUpRequestInput } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { RouterLink } from '~/components/router-link';
import { safeRedirect } from '~/lib/redirect';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/app/wallet/top-up')({
  validateSearch: (search: Record<string, unknown>) => {
    const credits = Number(search['credits']);
    // Where to go after paying or cancelling (the booking page sends people here and takes them back).
    const back = safeRedirect(search['return'], '');
    return {
      credits: Number.isFinite(credits) ? credits : undefined,
      return: back === '' ? undefined : back,
    };
  },
  component: TopUp,
});

function errorCode(error: unknown): string | undefined {
  if (error instanceof ConvexError) return (error.data as { code?: string }).code;
  return undefined;
}

/** The simulated checkout (plan/04): always succeeds, so no card details are asked for. */
function TopUp() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { credits: requested, return: returnTo } = Route.useSearch();

  if (!money.packsCredits) {
    return <p className="text-sm text-muted-foreground">{t('wallet.loading')}</p>;
  }
  const packs = money.packsCredits;
  const credits = requested !== undefined && packs.includes(requested) ? requested : packs[0]!;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('wallet.checkout.title')}</h1>
      <Checkout key={credits} credits={credits} packs={packs} returnTo={returnTo} />
    </>
  );
}

function Checkout({
  credits,
  packs,
  returnTo,
}: {
  credits: number;
  packs: number[];
  returnTo: string | undefined;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const navigate = useNavigate();
  const topUp = useMutation(api.wallet.topUp);
  const [failed, setFailed] = useState<'payment' | 'other' | null>(null);
  // One key per checkout attempt: a double click or a retry after a lost response adds the credits once.
  const [attemptKey] = useState(() => crypto.randomUUID());

  const { control, handleSubmit, formState } = useForm<TopUpRequestInput>({
    resolver: zodResolver(topUpRequestSchema),
    defaultValues: { credits, simulateFailure: false },
  });

  const price = money.inCurrency(credits * 100);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('wallet.checkout.summary')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          noValidate
          className="flex flex-col gap-4"
          onSubmit={handleSubmit(async (values) => {
            setFailed(null);
            try {
              await topUp({
                credits: values.credits,
                idempotencyKey: attemptKey,
                simulateFailure: values.simulateFailure,
              });
              if (returnTo) await navigate({ href: returnTo });
              else await navigate({ to: '/app/wallet', search: { added: values.credits } });
            } catch (error) {
              setFailed(errorCode(error) === 'PAYMENT_FAILED' ? 'payment' : 'other');
            }
          })}
        >
          <p className="rounded-lg border bg-muted p-3 text-sm text-foreground">
            {t('wallet.checkout.simulated')}
          </p>

          <dl className="grid grid-cols-[1fr_auto] gap-y-2 text-sm">
            <dt className="text-muted-foreground">{t('wallet.checkout.credits')}</dt>
            <dd className="text-right font-medium tabular-nums">{money.credits(credits * 100)}</dd>
            <dt className="text-muted-foreground">{t('wallet.checkout.price')}</dt>
            <dd className="text-right font-medium tabular-nums" data-testid="checkout-price">
              {price}
            </dd>
          </dl>

          {import.meta.env.DEV ? (
            <Controller
              control={control}
              name="simulateFailure"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id="simulate-failure"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="simulate-failure">
                    {t('wallet.checkout.devFailure')}
                  </FieldLabel>
                </Field>
              )}
            />
          ) : null}

          {failed ? (
            <p role="alert" className="text-sm text-destructive">
              {failed === 'payment' ? t('wallet.checkout.failed') : t('settings.saveFailed')}
            </p>
          ) : null}

          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" disabled={formState.isSubmitting}>
              {formState.isSubmitting
                ? t('wallet.checkout.paying')
                : t('wallet.checkout.pay', { price })}
            </Button>
            <RouterLink
              href={returnTo ?? '/app/wallet'}
              className={buttonVariants({ variant: 'ghost' })}
            >
              {t('wallet.checkout.cancel')}
            </RouterLink>
          </div>
        </form>

        <nav aria-label={t('wallet.checkout.otherPacks')} className="mt-6 border-t pt-4">
          <p className="mb-2 text-sm text-muted-foreground">{t('wallet.checkout.otherPacks')}</p>
          <ul className="flex flex-wrap gap-2">
            {packs.map((pack) => (
              <li key={pack}>
                <RouterLink
                  href={`/app/wallet/top-up?credits=${pack}${returnTo ? `&return=${encodeURIComponent(returnTo)}` : ''}`}
                  aria-current={pack === credits ? 'true' : undefined}
                  className={buttonVariants({
                    variant: pack === credits ? 'default' : 'outline',
                    size: 'sm',
                  })}
                >
                  {money.credits(pack * 100)}
                </RouterLink>
              </li>
            ))}
          </ul>
        </nav>
      </CardContent>
    </Card>
  );
}
