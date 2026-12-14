import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ConvexError } from 'convex/values';
import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { topUpRequestSchema, type TopUpRequestInput } from '@videdoo/shared';
import { ArrowLeftIcon, InfoIcon, WalletIcon } from 'lucide-react';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { FadeIn } from '@videdoo/ui/motion';
import { SuccessCheck } from '@videdoo/ui/patterns';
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
  staticData: { layout: 'feed' },
});

/** How long the success check shows before the page moves on. */
const SUCCESS_MS = 900;

function errorCode(error: unknown): string | undefined {
  if (error instanceof ConvexError) return (error.data as { code?: string }).code;
  return undefined;
}

/** The simulated checkout (plan/04): always succeeds, so no card details are asked for. */
function TopUp() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { credits: requested, return: returnTo } = Route.useSearch();

  const packs = money.packsCredits;
  const credits = packs
    ? requested !== undefined && packs.includes(requested)
      ? requested
      : packs[0]!
    : undefined;

  return (
    <div className="mx-auto flex w-full max-w-md flex-col gap-4">
      <RouterLink
        href={returnTo ?? '/app/wallet'}
        className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground"
      >
        <ArrowLeftIcon className="size-4" aria-hidden />
        {t('wallet.checkout.cancel')}
      </RouterLink>
      <h1 className="text-title font-semibold tracking-tight">{t('wallet.checkout.title')}</h1>
      {packs && credits !== undefined ? (
        <Checkout key={credits} credits={credits} packs={packs} returnTo={returnTo} />
      ) : (
        <Skeleton className="h-[420px] rounded-xl" />
      )}
    </div>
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
  const [done, setDone] = useState(false);
  // One key per checkout attempt: a double click or a retry after a lost response adds the credits once.
  const [attemptKey] = useState(() => crypto.randomUUID());

  const { control, handleSubmit, formState } = useForm<TopUpRequestInput>({
    resolver: zodResolver(topUpRequestSchema),
    defaultValues: { credits, simulateFailure: false },
  });

  const price = money.inCurrency(credits * 100);

  if (done) {
    return (
      <Card>
        <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
          <SuccessCheck />
          <output className="text-heading font-semibold" data-testid="top-up-success">
            {t('wallet.topUpDone', { amount: money.credits(credits * 100) })}
          </output>
        </CardContent>
      </Card>
    );
  }

  return (
    <FadeIn>
      <Card>
        <CardContent className="flex flex-col gap-5">
          <div className="flex flex-col items-center gap-2 rounded-xl bg-brand-soft px-4 py-6 text-center text-brand-soft-foreground">
            <WalletIcon className="size-6" aria-hidden />
            <p className="text-display leading-none font-semibold tabular-nums">
              {money.credits(credits * 100)}
            </p>
            <p className="text-sm">{t('wallet.approx', { amount: price })}</p>
          </div>

          <nav aria-label={t('wallet.checkout.otherPacks')}>
            <ul className="grid grid-cols-4 gap-2">
              {packs.map((pack) => (
                <li key={pack}>
                  <RouterLink
                    href={`/app/wallet/top-up?credits=${pack}${returnTo ? `&return=${encodeURIComponent(returnTo)}` : ''}`}
                    aria-current={pack === credits ? 'true' : undefined}
                    aria-label={money.credits(pack * 100)}
                    className={cn(
                      buttonVariants({
                        variant: pack === credits ? 'brand' : 'outline',
                        size: 'sm',
                      }),
                      'w-full tabular-nums',
                    )}
                  >
                    {pack}
                  </RouterLink>
                </li>
              ))}
            </ul>
          </nav>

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
                // A short success check, then on to the wallet (or back to the booking).
                setDone(true);
                await new Promise((resolve) => setTimeout(resolve, SUCCESS_MS));
                if (returnTo) await navigate({ href: returnTo });
                else await navigate({ to: '/app/wallet', search: { added: values.credits } });
              } catch (error) {
                setFailed(errorCode(error) === 'PAYMENT_FAILED' ? 'payment' : 'other');
              }
            })}
          >
            <dl className="grid grid-cols-[1fr_auto] gap-y-2 border-y py-3 text-sm">
              <dt className="text-muted-foreground">{t('wallet.checkout.credits')}</dt>
              <dd className="text-right font-medium tabular-nums">
                {money.credits(credits * 100)}
              </dd>
              <dt className="text-muted-foreground">{t('wallet.checkout.price')}</dt>
              <dd className="text-right font-semibold tabular-nums" data-testid="checkout-price">
                {price}
              </dd>
            </dl>

            <p className="flex items-start gap-2 rounded-lg bg-info-soft p-3 text-small text-info-soft-foreground">
              <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
              {t('wallet.checkout.simulated')}
            </p>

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

            <Button
              type="submit"
              variant="brand"
              size="lg"
              className="w-full"
              disabled={formState.isSubmitting}
            >
              {formState.isSubmitting
                ? t('wallet.checkout.paying')
                : t('wallet.checkout.pay', { price })}
            </Button>
          </form>
        </CardContent>
      </Card>
    </FadeIn>
  );
}
