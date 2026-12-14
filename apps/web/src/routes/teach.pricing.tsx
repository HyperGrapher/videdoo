import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { CheckCircle2Icon, EyeOffIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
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
import { PageLayout } from '@videdoo/ui/app-shell';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Loadable, PageHeader, SectionCard, SkeletonCard } from '@videdoo/ui/patterns';
import { BookingRail, offeredLengths } from '~/components/profile/booking-rail';
import { RecordingBanner } from '~/components/recording-banner';
import { UnsavedBar } from '~/components/unsaved-bar';
import { errorCode } from '~/lib/errors';
import { percentOf, youEarnCents } from '~/lib/pricing-earn';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/teach/pricing')({
  component: Pricing,
  staticData: { layout: 'dashboard' },
});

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

  if (profile === null) {
    return (
      <PageLayout layout="dashboard">
        <PageHeader title={t('pricing.title')} subtitle={t('pricing.body')} />
        <p role="alert">{t('pricing.noProfile')}</p>
      </PageLayout>
    );
  }
  return (
    <Loadable
      loading={profile === undefined || policy === undefined}
      skeleton={
        <PageLayout layout="dashboard" rail={<SkeletonCard rows={4} />}>
          <PageHeader title={t('pricing.title')} subtitle={t('pricing.body')} />
          <SkeletonCard rows={4} />
          <SkeletonCard rows={4} />
        </PageLayout>
      }
    >
      {profile && policy ? <PricingForm profile={profile} policy={policy} /> : null}
    </Loadable>
  );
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
  const [railLength, setRailLength] = useState<25 | 50>(25);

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
    earned?: { amount: string; percent: number },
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
      {earned ? (
        <FieldDescription data-testid={`earn-${name}`}>
          {earned.percent === 0
            ? t('pricing.youEarnAll', { amount: earned.amount })
            : t('pricing.youEarn', { amount: earned.amount, percent: earned.percent })}
        </FieldDescription>
      ) : null}
      {fieldError(name) ? <FieldError>{fieldError(name)}</FieldError> : null}
    </Field>
  );

  const cents = (credits: number | undefined) =>
    credits === undefined || Number.isNaN(credits) ? undefined : creditsToCents(credits);
  const unit25 = cents(values.lesson25);
  const unit50 = cents(values.lesson50);

  // What the booking card on the teacher's profile would show for the prices in the form.
  const preview = useMemo(() => {
    const prices = {
      lesson25: cents(values.lesson25),
      lesson50: cents(values.lesson50),
      trial25: values.offersTrial ? cents(values.trial25) : undefined,
      trial50: values.offersTrial ? cents(values.trial50) : undefined,
    };
    const packageDiscounts: Record<string, number | undefined> = {};
    for (const size of PACKAGE_SIZES) {
      const key = packageDiscountKey(size);
      const discount = values[key];
      packageDiscounts[key] =
        discount !== undefined &&
        Number.isInteger(discount) &&
        discount > 0 &&
        discount <= maxDiscount
          ? discount
          : undefined;
    }
    return { prices, offersTrial: !!values.offersTrial, packageDiscounts };
  }, [values, maxDiscount]);
  const lengths = offeredLengths(preview.prices);
  const previewLength = lengths.includes(railLength) ? railLength : (lengths[0] ?? railLength);

  const earn = (priceCredits: number | undefined, kind: 'single' | 'trial') => {
    const price = cents(priceCredits);
    if (price === undefined || price <= 0) return undefined;
    const bp = policy.commissionBp[kind];
    return {
      amount: money.credits(youEarnCents(price, bp, policy.holdbackBp)),
      percent: percentOf(bp),
    };
  };

  const onSubmit = handleSubmit(async (formValues) => {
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
        prices: Object.fromEntries(Object.entries(input.prices).filter(([, v]) => v !== undefined)),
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
  });

  return (
    <PageLayout
      layout="dashboard"
      rail={
        <section aria-labelledby="pricing-preview-title" className="flex flex-col gap-2">
          <div className="flex flex-col gap-0.5 px-1">
            <h2 id="pricing-preview-title" className="text-subheading">
              {t('pricing.previewTitle')}
            </h2>
            <p className="text-sm text-muted-foreground">{t('pricing.previewBody')}</p>
          </div>
          {lengths.length > 0 ? (
            <BookingRail
              preview
              teacher={preview}
              length={previewLength}
              onLengthChange={setRailLength}
              canMessage={false}
            />
          ) : (
            <p
              className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground"
              data-testid="pricing-preview-empty"
            >
              {t('pricing.previewEmpty')}
            </p>
          )}
        </section>
      }
    >
      <PageHeader title={t('pricing.title')} subtitle={t('pricing.body')} />
      <RecordingBanner />
      <div className="flex flex-wrap items-center gap-3">
        <output
          className="inline-flex items-center gap-2 rounded-full border bg-brand-soft px-3 py-1.5 text-sm text-brand-soft-foreground"
          data-testid="pricing-listed"
        >
          {profile.listed ? (
            <CheckCircle2Icon aria-hidden="true" className="size-4" />
          ) : (
            <EyeOffIcon aria-hidden="true" className="size-4" />
          )}
          {profile.listed ? t('pricing.listed') : t('pricing.notListed')}
        </output>
        <output className="text-sm" data-testid="pricing-status">
          {status === 'saved' && !formState.isDirty ? (
            <span className="text-success-soft-foreground">{t('pricing.saved')}</span>
          ) : null}
        </output>
      </div>
      <form noValidate className="flex flex-col gap-4 pb-24" onSubmit={onSubmit}>
        <SectionCard
          title={t('pricing.lessonsTitle')}
          description={t('pricing.lessonsHint', { min: fmt(limits.min), max: fmt(limits.max) })}
        >
          <FieldGroup>
            {price('lesson25', t('pricing.lesson25'), earn(values.lesson25, 'single'))}
            {price('lesson50', t('pricing.lesson50'), earn(values.lesson50, 'single'))}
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
                {price('trial25', t('pricing.trial25'), earn(values.trial25, 'trial'))}
                {price('trial50', t('pricing.trial50'), earn(values.trial50, 'trial'))}
              </>
            ) : null}
          </FieldGroup>
        </SectionCard>

        <SectionCard
          title={t('pricing.packagesTitle')}
          description={t('pricing.packagesHint', { max: maxDiscount })}
        >
          <FieldGroup>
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
        </SectionCard>

        <UnsavedBar
          dirty={formState.isDirty}
          saving={formState.isSubmitting}
          failed={status === 'failed'}
          error={status === 'failed' ? t('pricing.saveFailed') : undefined}
          onDiscard={() => {
            setStatus('idle');
            reset(initialValues(profile));
          }}
          saveLabel={t('pricing.save')}
          saveTestId="pricing-save"
        />
      </form>
    </PageLayout>
  );
}
