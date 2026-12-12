import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useEffect, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  PACKAGE_SIZES,
  centsToCredits,
  formatCredits,
  packageDiscountKey,
  packagePrice,
  priceLimitsFor,
  pricingFromForm,
  validatePricing,
  creditsToCents,
  type PricingFormValues,
  type PricingIssue,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/teach/pricing')({ component: Pricing });

const amount = z.number().optional();
const pricingFormSchema = z.object({
  lesson25: amount,
  lesson50: amount,
  offersTrial: z.boolean(),
  trial25: amount,
  trial50: amount,
  pack5: amount,
  pack10: amount,
  pack15: amount,
  pack20: amount,
});

/** Empty text is "not set"; anything that is not a number stays NaN so the schema flags it. */
const numberField = (text: unknown) => {
  if (text === '' || text === undefined || text === null) return undefined;
  return Number(String(text).replace(',', '.'));
};

type Profile = NonNullable<ReturnType<typeof useQuery<typeof api.teachers.mine>>>;

function initialValues(profile: Profile): PricingFormValues {
  const credits = (cents: number | undefined) =>
    cents === undefined ? undefined : centsToCredits(cents);
  return {
    lesson25: credits(profile.prices.lesson25),
    lesson50: credits(profile.prices.lesson50),
    offersTrial: profile.offersTrial,
    trial25: credits(profile.prices.trial25),
    trial50: credits(profile.prices.trial50),
    pack5: profile.packageDiscounts.pack5,
    pack10: profile.packageDiscounts.pack10,
    pack15: profile.packageDiscounts.pack15,
    pack20: profile.packageDiscounts.pack20,
  };
}

function Pricing() {
  const { t } = useTranslation('common');
  const profile = useQuery(api.teachers.mine);
  const policy = useQuery(api.settings.get);

  if (profile === undefined || policy === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  if (profile === null) {
    return <p role="alert">{t('pricing.noProfile')}</p>;
  }
  return <PricingForm profile={profile} policy={policy} />;
}

function PricingForm({
  profile,
  policy,
}: {
  profile: Profile;
  policy: NonNullable<ReturnType<typeof useQuery<typeof api.settings.get>>>;
}) {
  const { t, i18n } = useTranslation('common');
  const money = useMoney();
  const update = useMutation(api.teachers.updatePricing);
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');

  const limits = priceLimitsFor(policy, profile.type);
  const maxDiscount = policy.maxPackageDiscountPct;
  const fmt = (cents: number) => formatCredits(cents, i18n.language);

  const { register, control, handleSubmit, setError, reset, formState } =
    useForm<PricingFormValues>({
      resolver: zodResolver(pricingFormSchema),
      defaultValues: initialValues(profile),
    });
  // Another tab or the server changed the prices: the form follows.
  const saved = JSON.stringify([profile.prices, profile.packageDiscounts, profile.offersTrial]);
  useEffect(() => reset(initialValues(profile)), [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const offersTrial = useWatch({ control, name: 'offersTrial' });
  const values = useWatch({ control });
  const errors = formState.errors;

  const message = (issue: PricingIssue) => {
    switch (issue.code) {
      case 'PRICE_REQUIRED':
        return t('pricing.errors.required');
      case 'PRICE_BELOW_MIN':
        return t('pricing.errors.below', { min: fmt(limits.min) });
      case 'PRICE_ABOVE_MAX':
        return t('pricing.errors.above', { max: fmt(limits.max) });
      case 'TRIAL_PRICE_REQUIRED':
        return t('pricing.errors.trialRequired');
      case 'DISCOUNT_INVALID':
        return t('pricing.errors.discountInvalid');
      case 'DISCOUNT_TOO_HIGH':
        return t('pricing.errors.discountHigh', { max: maxDiscount });
      default:
        return t('pricing.errors.invalid');
    }
  };

  const fieldError = (name: keyof PricingFormValues) =>
    errors[name]?.message ?? (errors[name] ? t('pricing.errors.invalid') : undefined);

  const price = (
    name: 'lesson25' | 'lesson50' | 'trial25' | 'trial50',
    label: string,
    hint?: string,
  ) => (
    <Field data-invalid={!!errors[name]}>
      <FieldLabel htmlFor={`price-${name}`}>{label}</FieldLabel>
      <div className="flex items-center gap-2">
        <Input
          id={`price-${name}`}
          inputMode="decimal"
          className="max-w-40"
          aria-invalid={!!errors[name]}
          {...register(name, { setValueAs: numberField })}
        />
        <span className="text-sm text-muted-foreground">{t('pricing.credits')}</span>
      </div>
      {hint ? <FieldDescription>{hint}</FieldDescription> : null}
      {fieldError(name) ? <FieldError>{fieldError(name)}</FieldError> : null}
    </Field>
  );

  const unit25 =
    values.lesson25 === undefined || Number.isNaN(values.lesson25)
      ? undefined
      : creditsToCents(values.lesson25);
  const unit50 =
    values.lesson50 === undefined || Number.isNaN(values.lesson50)
      ? undefined
      : creditsToCents(values.lesson50);

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('pricing.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('pricing.body')}</p>
      <output
        className="block rounded-lg border bg-brand-soft p-3 text-sm text-brand-soft-foreground"
        data-testid="pricing-listed"
      >
        {profile.listed ? t('pricing.listed') : t('pricing.notListed')}
      </output>
      <form
        noValidate
        className="flex flex-col gap-4"
        onSubmit={handleSubmit(async (formValues) => {
          setStatus('idle');
          const input = pricingFromForm(formValues);
          const issues = validatePricing(input, limits, maxDiscount);
          if (issues.length > 0) {
            for (const issue of issues) {
              const name = (
                issue.field === 'lesson' ? 'lesson25' : issue.field
              ) as keyof PricingFormValues;
              setError(name, { message: message(issue) });
            }
            return;
          }
          try {
            await update({
              prices: Object.fromEntries(
                Object.entries(input.prices).filter(([, v]) => v !== undefined),
              ),
              packageDiscounts: Object.fromEntries(
                Object.entries(input.discounts).filter(([, v]) => v !== undefined),
              ),
              offersTrial: input.offersTrial,
            });
            setStatus('saved');
          } catch (error) {
            setStatus('failed');
            void errorCode(error);
          }
        })}
      >
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t('pricing.lessonsTitle')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <p className="text-sm text-muted-foreground">
                {t('pricing.lessonsHint', { min: fmt(limits.min), max: fmt(limits.max) })}
              </p>
              {price('lesson25', t('pricing.lesson25'))}
              {price('lesson50', t('pricing.lesson50'))}
              <Controller
                control={control}
                name="offersTrial"
                render={({ field }) => (
                  <Field orientation="horizontal">
                    <Checkbox
                      id="offers-trial"
                      checked={field.value}
                      onCheckedChange={(checked) => field.onChange(checked === true)}
                    />
                    <FieldLabel htmlFor="offers-trial">{t('pricing.trialToggle')}</FieldLabel>
                  </Field>
                )}
              />
              {offersTrial ? (
                <>
                  <p className="text-sm text-muted-foreground">{t('pricing.trialHint')}</p>
                  {price('trial25', t('pricing.trial25'))}
                  {price('trial50', t('pricing.trial50'))}
                </>
              ) : null}
            </FieldGroup>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t('pricing.packagesTitle')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <FieldGroup>
              <p className="text-sm text-muted-foreground">
                {t('pricing.packagesHint', { max: maxDiscount })}
              </p>
              {PACKAGE_SIZES.map((size) => {
                const key = packageDiscountKey(size);
                const discount = values[key];
                const valid = discount !== undefined && Number.isInteger(discount) && discount > 0;
                return (
                  <Field key={size} data-invalid={!!errors[key]}>
                    <FieldLabel htmlFor={`discount-${key}`}>
                      {t('pricing.packDiscount', { count: size })}
                    </FieldLabel>
                    <Input
                      id={`discount-${key}`}
                      inputMode="numeric"
                      className="max-w-40"
                      aria-invalid={!!errors[key]}
                      {...register(key, { setValueAs: numberField })}
                    />
                    {valid
                      ? (
                          [
                            [unit25, 25],
                            [unit50, 50],
                          ] as const
                        ).map(([unit, minutes]) =>
                          unit === undefined ? null : (
                            <FieldDescription key={minutes}>
                              {t('pricing.packPrice', {
                                count: size,
                                minutes,
                                price: money.credits(packagePrice(unit, size, discount).priceCents),
                              })}
                            </FieldDescription>
                          ),
                        )
                      : null}
                    {fieldError(key) ? <FieldError>{fieldError(key)}</FieldError> : null}
                  </Field>
                );
              })}
            </FieldGroup>
          </CardContent>
        </Card>

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" disabled={formState.isSubmitting}>
            {formState.isSubmitting ? t('pricing.saving') : t('pricing.save')}
          </Button>
          <output className="text-sm" data-testid="pricing-status">
            {status === 'saved' ? t('pricing.saved') : null}
            {status === 'failed' ? (
              <span className="text-destructive">{t('pricing.saveFailed')}</span>
            ) : null}
          </output>
        </div>
      </form>
    </>
  );
}
