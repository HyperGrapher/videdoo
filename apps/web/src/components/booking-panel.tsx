import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  DEFAULT_BOOKING_POLICY,
  LESSON_DURATIONS,
  PACKAGE_SIZES,
  lessonPriceFor,
  packageDiscountKey,
  packageLessonCents,
  packagePrice,
  type BookingKind,
} from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldDescription, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { useCurrentUser } from '~/components/current-user';
import { OptionSelect } from '~/components/option-select';
import { RouterLink } from '~/components/router-link';
import { SlotPicker } from '~/components/slot-picker';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

type Teacher = NonNullable<ReturnType<typeof useQuery<typeof api.teachers.get>>>;

const bookingSchema = z.object({
  kind: z.enum(['trial', 'single', 'package']),
  durationMin: z.union([z.literal(25), z.literal(50)]),
  language: z.string().min(1),
  note: z.string().max(DEFAULT_BOOKING_POLICY.maxNoteChars),
  startsAt: z.number(),
});
type BookingForm = z.infer<typeof bookingSchema>;

/** Booking and package purchase on a teacher's profile (plan/03 "Booking"). */
export function BookingPanel({ teacher }: { teacher: Teacher }) {
  const { t } = useTranslation('common');
  const state = useCurrentUser();

  if (state.status === 'loading' || state.status === 'syncing') {
    return (
      <Panel>
        <output className="text-sm text-muted-foreground">{t('auth.loading')}</output>
      </Panel>
    );
  }
  if (state.status !== 'ready') {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground">{t('booking.signInBody')}</p>
        <RouterLink
          href={`/sign-in?redirect=${encodeURIComponent(`/teachers/${teacher._id}`)}`}
          className={buttonVariants()}
        >
          {t('booking.signIn')}
        </RouterLink>
      </Panel>
    );
  }
  if (state.user._id === teacher.userId) {
    return (
      <Panel>
        <p className="text-sm text-muted-foreground">{t('booking.ownProfile')}</p>
      </Panel>
    );
  }
  return <BookingForm teacher={teacher} />;
}

function Panel({ children }: { children: React.ReactNode }) {
  const { t } = useTranslation('common');
  return (
    <Card data-testid="booking-panel">
      <CardHeader>
        <CardTitle>
          <h2>{t('teachers.profile.bookTitle')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">{children}</CardContent>
    </Card>
  );
}

function BookingForm({ teacher }: { teacher: Teacher }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const book = useMutation(api.lessons.book);
  const packages = useQuery(api.packages.listMine);
  const wallet = useQuery(api.wallet.summary);
  const [done, setDone] = useState<null | { status: string; noteFiltered: boolean }>(null);
  const [failure, setFailure] = useState<string | null>(null);

  const trialOffered =
    teacher.offersTrial &&
    (teacher.prices.trial25 !== undefined || teacher.prices.trial50 !== undefined);
  const myPackages = (packages ?? []).filter(
    (pkg) => pkg.teacherId === teacher.userId && pkg.status === 'active' && pkg.lessonsLeft > 0,
  );
  const singleOffered =
    teacher.prices.lesson25 !== undefined || teacher.prices.lesson50 !== undefined;

  const firstKind: BookingKind = trialOffered ? 'trial' : 'single';
  const { control, handleSubmit, setValue, resetField, register, formState } = useForm<BookingForm>(
    {
      resolver: zodResolver(bookingSchema),
      defaultValues: {
        kind: firstKind,
        durationMin: (trialOffered
          ? teacher.prices.trial25 !== undefined
            ? 25
            : 50
          : teacher.prices.lesson50 !== undefined
            ? 50
            : 25) as 25 | 50,
        language: teacher.teachingLanguages[0]?.code ?? 'en',
        note: '',
        startsAt: undefined,
      },
    },
  );
  const kind = useWatch({ control, name: 'kind' });
  const durationMin = useWatch({ control, name: 'durationMin' });
  const startsAt = useWatch({ control, name: 'startsAt' });
  const note = useWatch({ control, name: 'note' });

  const packageForDuration = myPackages.find((pkg) => pkg.durationMin === durationMin);
  const durationsFor = (k: BookingKind) =>
    LESSON_DURATIONS.filter((d) =>
      k === 'package'
        ? myPackages.some((pkg) => pkg.durationMin === d)
        : lessonPriceFor(teacher.prices, k, d) !== undefined,
    );
  const durations = durationsFor(kind);
  const price =
    kind === 'package'
      ? packageForDuration
        ? packageLessonCents(packageForDuration.remainingCents, packageForDuration.lessonsLeft)
        : undefined
      : lessonPriceFor(teacher.prices, kind, durationMin);

  const kinds = (
    [
      trialOffered ? 'trial' : null,
      singleOffered ? 'single' : null,
      myPackages.length > 0 ? 'package' : null,
    ] as const
  ).filter((k): k is BookingKind => k !== null);

  const pickKind = (next: BookingKind) => {
    setValue('kind', next);
    const options = durationsFor(next);
    if (!options.includes(durationMin) && options[0]) setValue('durationMin', options[0]);
    resetField('startsAt');
  };

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);
    try {
      const result = await book({
        teacherId: teacher.userId as Id<'users'>,
        language: values.language as 'tr',
        kind: values.kind,
        durationMin: values.durationMin,
        startsAt: values.startsAt,
        ...(values.kind === 'package' && packageForDuration
          ? { packageId: packageForDuration._id }
          : {}),
        ...(values.note.trim() ? { note: values.note } : {}),
      });
      setDone({ status: result.status, noteFiltered: result.noteFiltered });
    } catch (error) {
      setFailure(errorCode(error) ?? 'UNKNOWN');
    }
  });

  const languageOptions = useMemo(
    () => teacher.teachingLanguages.map((l) => ({ value: l.code, label: names(l.code) })),
    [teacher.teachingLanguages, names],
  );
  const insufficient =
    price !== undefined &&
    wallet !== undefined &&
    kind !== 'package' &&
    wallet.balanceCents < price;

  if (done) {
    return (
      <Panel>
        <output className="block font-medium" data-testid="booking-done">
          {t(done.status === 'confirmed' ? 'booking.doneConfirmed' : 'booking.doneRequested', {
            name: teacher.displayName,
          })}
        </output>
        {done.noteFiltered ? (
          <p className="text-sm text-muted-foreground">{t('booking.noteFiltered')}</p>
        ) : null}
        <RouterLink href="/app/lessons" className={buttonVariants()}>
          {t('booking.viewLessons')}
        </RouterLink>
      </Panel>
    );
  }

  return (
    <>
      <Panel>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          {kinds.length > 1 ? (
            <fieldset className="flex flex-col gap-2">
              <legend className="mb-1 text-sm font-medium">{t('booking.kind')}</legend>
              {kinds.map((k) => (
                <label key={k} className="flex items-center gap-2 text-sm">
                  <input
                    type="radio"
                    name="kind"
                    value={k}
                    checked={kind === k}
                    onChange={() => pickKind(k)}
                    className="size-4 accent-brand-emphasis"
                  />
                  <span>
                    {k === 'package'
                      ? t('booking.kinds.package', {
                          left: packageForDuration?.lessonsLeft ?? myPackages[0]?.lessonsLeft,
                        })
                      : t(`booking.kinds.${k}`)}
                  </span>
                </label>
              ))}
            </fieldset>
          ) : null}

          {teacher.teachingLanguages.length > 1 ? (
            <Field>
              <FieldLabel htmlFor="booking-language">{t('booking.language')}</FieldLabel>
              <Controller
                control={control}
                name="language"
                render={({ field }) => (
                  <OptionSelect
                    id="booking-language"
                    value={field.value}
                    options={languageOptions}
                    onChange={field.onChange}
                  />
                )}
              />
            </Field>
          ) : null}

          <fieldset className="flex flex-wrap gap-4">
            <legend className="mb-1 text-sm font-medium">{t('booking.duration')}</legend>
            {durations.map((d) => (
              <label key={d} className="flex items-center gap-2 text-sm">
                <input
                  type="radio"
                  name="durationMin"
                  value={d}
                  checked={durationMin === d}
                  onChange={() => {
                    setValue('durationMin', d);
                    resetField('startsAt');
                  }}
                  className="size-4 accent-brand-emphasis"
                />
                {t('booking.minutes', { count: d })}
              </label>
            ))}
          </fieldset>

          <div>
            <h3 className="mb-2 text-sm font-medium">{t('booking.pickTime')}</h3>
            <SlotPicker
              teacherId={teacher.userId as Id<'users'>}
              durationMin={durationMin}
              selected={startsAt ?? null}
              onSelect={(ms) => setValue('startsAt', ms, { shouldValidate: true })}
            />
            {formState.errors.startsAt ? (
              <p className="mt-2 text-sm text-destructive" role="alert">
                {t('booking.errors.chooseTime')}
              </p>
            ) : null}
          </div>

          <Field data-invalid={Boolean(formState.errors.note)}>
            <FieldLabel htmlFor="booking-note">
              {t(kind === 'trial' ? 'booking.noteTrial' : 'booking.note')}
            </FieldLabel>
            <Textarea
              id="booking-note"
              rows={3}
              {...register('note')}
              aria-invalid={Boolean(formState.errors.note)}
            />
            <FieldDescription>
              {t('booking.noteHint', {
                count: note.length,
                max: DEFAULT_BOOKING_POLICY.maxNoteChars,
              })}
            </FieldDescription>
            {formState.errors.note ? <FieldError>{t('booking.errors.noteLong')}</FieldError> : null}
          </Field>

          {price !== undefined ? (
            <p className="text-sm" data-testid="booking-price">
              {t(kind === 'package' ? 'booking.priceFromPackage' : 'booking.price', {
                price: money.credits(price),
                currency: money.inCurrency(price),
              })}
            </p>
          ) : null}

          {insufficient ? (
            <p className="text-sm text-destructive" role="alert" data-testid="booking-insufficient">
              {t('booking.errors.INSUFFICIENT_FUNDS')}{' '}
              <RouterLink href="/app/wallet/top-up" className="underline underline-offset-4">
                {t('wallet.addCredits')}
              </RouterLink>
            </p>
          ) : null}
          {failure ? (
            <p className="text-sm text-destructive" role="alert" data-testid="booking-error">
              {t(`booking.errors.${failure}`, { defaultValue: t('booking.errors.UNKNOWN') })}
              {failure === 'INSUFFICIENT_FUNDS' ? (
                <>
                  {' '}
                  <RouterLink href="/app/wallet/top-up" className="underline underline-offset-4">
                    {t('wallet.addCredits')}
                  </RouterLink>
                </>
              ) : null}
            </p>
          ) : null}

          <p className="text-xs text-muted-foreground">{t('booking.recordingNotice')}</p>
          <Button
            type="submit"
            disabled={formState.isSubmitting || price === undefined}
            data-testid="booking-submit"
          >
            {teacher.instantBooking ? t('booking.bookNow') : t('booking.request')}
          </Button>
          {!teacher.instantBooking ? (
            <p className="text-xs text-muted-foreground">{t('booking.requestHint')}</p>
          ) : null}
        </form>
      </Panel>
      <PackagePurchase teacher={teacher} />
    </>
  );
}

function PackagePurchase({ teacher }: { teacher: Teacher }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const buy = useMutation(api.packages.buy);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const rows = PACKAGE_SIZES.flatMap((size) => {
    const discount = teacher.packageDiscounts[packageDiscountKey(size)];
    if (!discount) return [];
    return LESSON_DURATIONS.flatMap((durationMin) => {
      const unit = lessonPriceFor(teacher.prices, 'single', durationMin);
      if (unit === undefined) return [];
      return [
        { size, durationMin, discount, priceCents: packagePrice(unit, size, discount).priceCents },
      ];
    });
  });
  if (rows.length === 0) return null;

  const purchase = async (size: number, durationMin: number) => {
    setMessage(null);
    try {
      await buy({ teacherId: teacher.userId as Id<'users'>, durationMin, size });
      setConfirming(null);
      setMessage({ kind: 'ok', text: t('booking.packages.bought') });
    } catch (error) {
      setConfirming(null);
      const code = errorCode(error) ?? 'UNKNOWN';
      setMessage({
        kind: 'error',
        text: t(`booking.errors.${code}`, { defaultValue: t('booking.errors.UNKNOWN') }),
      });
    }
  };

  return (
    <Card data-testid="package-purchase">
      <CardHeader>
        <CardTitle>
          <h2>{t('booking.packages.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('booking.packages.body')}</p>
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const id = `${row.size}-${row.durationMin}`;
            return (
              <li key={id} className="flex flex-col gap-2 rounded-lg border p-3">
                <p className="text-sm">
                  {t('booking.packages.line', {
                    count: row.size,
                    minutes: row.durationMin,
                    discount: row.discount,
                    price: money.credits(row.priceCents),
                  })}
                </p>
                {confirming === id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => void purchase(row.size, row.durationMin)}>
                      {t('booking.packages.confirm', { price: money.credits(row.priceCents) })}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                      {t('booking.packages.cancel')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="self-start"
                    onClick={() => setConfirming(id)}
                  >
                    {t('booking.packages.buy')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {message ? (
          message.kind === 'error' ? (
            <p className="text-sm text-destructive" role="alert" data-testid="package-message">
              {message.text}
            </p>
          ) : (
            <output className="block text-sm" data-testid="package-message">
              {message.text}
            </output>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
