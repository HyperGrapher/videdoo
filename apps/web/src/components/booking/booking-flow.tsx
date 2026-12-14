import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, type useQuery } from 'convex/react';
import { CalendarPlusIcon, CheckIcon } from 'lucide-react';
import { useCallback, useId, useMemo, useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  DAY_MS,
  DEFAULT_BOOKING_POLICY,
  LESSON_DURATIONS,
  lessonPriceFor,
  packageLessonCents,
  type BookingKind,
} from '@videdoo/shared';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@videdoo/ui/components/ui/dialog';
import { Field, FieldDescription, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { toast } from '@videdoo/ui/components/ui/toast';
import { useMediaQuery } from '@videdoo/ui/hooks/use-media-query';
import { cn } from '@videdoo/ui/lib/utils';
import { FadeIn } from '@videdoo/ui/motion';
import {
  PageHeader,
  SegmentedControl,
  Stepper,
  StickyActionBar,
  SuccessCheck,
  MoneyText,
} from '@videdoo/ui/patterns';
import { useCurrentUser } from '~/components/current-user';
import { LearningProfileForm } from '~/components/learning-profile-form';
import { OptionSelect } from '~/components/option-select';
import { RouterLink } from '~/components/router-link';
import { type TeacherCardData } from '~/components/teacher-card';
import { bookingHref, type BookingSearch } from '~/lib/booking-link';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { downloadLessonIcs } from '~/lib/lesson-ics';
import { BookingSummary, SubmitButton, type SummaryData } from './booking-summary';
import { BookingTimes } from './booking-times';
import { PackagePurchase } from './package-purchase';

type Teacher = TeacherCardData & {
  about: string;
  packageDiscounts: Parameters<typeof PackagePurchase>[0]['teacher']['packageDiscounts'];
  maxPackageDiscountPct: number;
};

const bookingSchema = z.object({
  kind: z.enum(['trial', 'single', 'package']),
  durationMin: z.union([z.literal(25), z.literal(50)]),
  language: z.string().min(1),
  note: z.string().max(DEFAULT_BOOKING_POLICY.maxNoteChars),
  startsAt: z.number(),
});
type BookingForm = z.infer<typeof bookingSchema>;

/** Errors about the chosen time show on step 2; the rest next to the button. */
const TIME_ERRORS = new Set(['SLOT_TAKEN', 'STUDENT_BUSY', 'TOO_FAR_AHEAD']);

function StepCard({
  index,
  done,
  title,
  children,
  testId,
}: {
  index: number;
  done: boolean;
  title: string;
  children: React.ReactNode;
  testId?: string;
}) {
  const id = useId();
  return (
    <Card as="section" aria-labelledby={id} className="gap-4" data-testid={testId}>
      <div className="flex items-center gap-3 px-(--card-spacing)">
        <span
          aria-hidden="true"
          className={cn(
            'grid size-7 shrink-0 place-items-center rounded-full text-sm font-semibold tabular-nums',
            done ? 'bg-brand text-brand-foreground' : 'bg-brand-soft text-brand-soft-foreground',
          )}
        >
          {done ? <CheckIcon className="size-4" /> : index}
        </span>
        <h2 id={id} className="text-subheading">
          {title}
        </h2>
      </div>
      <CardContent className="flex flex-col gap-4">{children}</CardContent>
    </Card>
  );
}

/** One lesson type as a radio card: the radio is the input, the card its label. */
function KindCard({
  kind,
  checked,
  onSelect,
  title,
  description,
  price,
}: {
  kind: BookingKind;
  checked: boolean;
  onSelect: () => void;
  title: string;
  description: string;
  price: React.ReactNode;
}) {
  const id = useId();
  return (
    <label
      className={cn(
        'relative flex cursor-pointer flex-col gap-1 rounded-xl border bg-card p-3 text-sm transition-colors duration-fast hover:bg-muted/50',
        'has-[:checked]:border-brand has-[:checked]:bg-brand-soft has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/50',
      )}
    >
      <input
        type="radio"
        name="kind"
        value={kind}
        checked={checked}
        onChange={onSelect}
        aria-labelledby={`${id}-title`}
        aria-describedby={`${id}-desc`}
        className="absolute inset-0 size-full cursor-pointer opacity-0"
      />
      <span id={`${id}-title`} className="font-medium">
        {title}
      </span>
      <span id={`${id}-desc`} className="text-caption text-muted-foreground">
        {description}
      </span>
      <span className="mt-1 font-semibold tabular-nums">{price}</span>
    </label>
  );
}

/** The booking page offers eight weeks ahead (`BookingTimes`); a `?slot=` outside that is stale. */
function linkedSlot(slot: number | undefined): number | undefined {
  if (slot === undefined) return undefined;
  const now = Date.now();
  return slot > now && slot < now + 56 * DAY_MS ? slot : undefined;
}

/**
 * The booking page (spec §8.4, decision D4): three step cards and a summary rail, using the same
 * mutation and rules as the panel it replaced (`lessons.book`, slot rules and prices unchanged).
 */
export function BookingFlow({
  teacher,
  initial,
  balanceCents,
  packages,
}: {
  teacher: Teacher;
  initial: BookingSearch;
  balanceCents: number | undefined;
  packages: NonNullable<ReturnType<typeof useQuery<typeof api.packages.listMine>>>;
}) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const current = useCurrentUser();
  const book = useMutation(api.lessons.book);
  const isDesktop = useMediaQuery('(min-width: 1024px)');
  const [done, setDone] = useState<null | {
    lessonId: string;
    status: string;
    noteFiltered: boolean;
    startsAt: number;
    endsAt: number;
    language: string;
  }>(null);
  const [failure, setFailure] = useState<string | null>(null);
  const [timeError, setTimeError] = useState<string | null>(null);
  const [profileOpen, setProfileOpen] = useState(false);

  const trialOffered =
    teacher.offersTrial &&
    (teacher.prices.trial25 !== undefined || teacher.prices.trial50 !== undefined);
  const myPackages = packages.filter(
    (pkg) => pkg.teacherId === teacher.userId && pkg.status === 'active' && pkg.lessonsLeft > 0,
  );
  const singleOffered =
    teacher.prices.lesson25 !== undefined || teacher.prices.lesson50 !== undefined;
  const kinds = (
    [
      trialOffered ? 'trial' : null,
      singleOffered ? 'single' : null,
      myPackages.length > 0 ? 'package' : null,
    ] as const
  ).filter((k): k is BookingKind => k !== null);

  const durationsFor = (k: BookingKind) =>
    LESSON_DURATIONS.filter((d) =>
      k === 'package'
        ? myPackages.some((pkg) => pkg.durationMin === d)
        : lessonPriceFor(teacher.prices, k, d) !== undefined,
    );
  const firstKind: BookingKind =
    initial.kind && kinds.includes(initial.kind) ? initial.kind : (kinds[0] ?? 'single');
  const firstDurations = durationsFor(firstKind);
  const firstDuration = (
    initial.length && firstDurations.includes(initial.length)
      ? initial.length
      : (firstDurations[0] ?? 50)
  ) as 25 | 50;

  // A time from an old link (in the past, or further out than anyone can book) is not selected.
  const [slotFromLink] = useState(() => linkedSlot(initial.slot));

  const { control, handleSubmit, setValue, resetField, register, formState } = useForm<BookingForm>(
    {
      resolver: zodResolver(bookingSchema),
      defaultValues: {
        kind: firstKind,
        durationMin: firstDuration,
        language: teacher.teachingLanguages[0]?.code ?? 'en',
        note: '',
        startsAt: slotFromLink,
      },
    },
  );
  const kind = useWatch({ control, name: 'kind' });
  const durationMin = useWatch({ control, name: 'durationMin' });
  const startsAt = useWatch({ control, name: 'startsAt' });
  const language = useWatch({ control, name: 'language' });
  const note = useWatch({ control, name: 'note' });

  const packageForDuration = myPackages.find((pkg) => pkg.durationMin === durationMin);
  const durations = durationsFor(kind);
  const priceOf = (k: BookingKind, d: 25 | 50) =>
    k === 'package' ? undefined : lessonPriceFor(teacher.prices, k, d);
  const price =
    kind === 'package'
      ? packageForDuration
        ? packageLessonCents(packageForDuration.remainingCents, packageForDuration.lessonsLeft)
        : undefined
      : lessonPriceFor(teacher.prices, kind, durationMin);
  const insufficient =
    price !== undefined && balanceCents !== undefined && kind !== 'package' && balanceCents < price;

  const pickKind = (next: BookingKind) => {
    setValue('kind', next);
    const options = durationsFor(next);
    if (!options.includes(durationMin) && options[0]) setValue('durationMin', options[0]);
    resetField('startsAt');
    setTimeError(null);
  };
  const pickDuration = (next: 25 | 50) => {
    setValue('durationMin', next);
    resetField('startsAt');
    setTimeError(null);
  };
  const onGone = useCallback(() => {
    resetField('startsAt');
    setTimeError('SLOT_TAKEN');
  }, [resetField]);

  const onSubmit = handleSubmit(async (values) => {
    setFailure(null);
    setTimeError(null);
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
      setDone({
        lessonId: result.lessonId,
        status: result.status,
        noteFiltered: result.noteFiltered,
        startsAt: values.startsAt,
        endsAt: values.startsAt + values.durationMin * 60_000,
        language: values.language,
      });
      toast({
        title: t(
          result.status === 'confirmed' ? 'booking.toastConfirmed' : 'booking.toastRequested',
        ),
      });
    } catch (error) {
      const code = errorCode(error) ?? 'UNKNOWN';
      if (TIME_ERRORS.has(code)) {
        setTimeError(code);
        resetField('startsAt');
      } else {
        setFailure(code);
        toast({
          title: t(`booking.errors.${code}`, { defaultValue: t('booking.errors.UNKNOWN') }),
          priority: 'high',
        });
      }
    }
  });

  const languageOptions = useMemo(
    () => teacher.teachingLanguages.map((l) => ({ value: l.code, label: names(l.code) })),
    [teacher.teachingLanguages, names],
  );
  const learning = current.status === 'ready' ? current.user.learning : [];
  const returnHref = bookingHref(teacher._id, {
    kind,
    length: durationMin,
    ...(startsAt !== undefined ? { slot: startsAt } : {}),
  });
  const ready = price !== undefined && startsAt !== undefined && !insufficient;
  const stepsDone = [true, startsAt !== undefined, false];
  const submitLabel = teacher.instantBooking ? t('booking.bookNow') : t('booking.request');

  if (done) {
    const title = t('lessons.title', { language: names(done.language), name: teacher.displayName });
    return (
      <FadeIn>
        <Card
          as="section"
          aria-labelledby="booking-done-title"
          className="items-center gap-4 p-8 text-center"
        >
          <SuccessCheck />
          <output data-testid="booking-done" className="flex flex-col gap-2">
            <h2 id="booking-done-title" className="text-heading">
              {t(done.status === 'confirmed' ? 'booking.doneConfirmed' : 'booking.doneRequested', {
                name: teacher.displayName,
              })}
            </h2>
            {done.status !== 'confirmed' ? (
              <p className="text-sm text-muted-foreground">{t('booking.doneRequestedNote')}</p>
            ) : null}
            {done.noteFiltered ? (
              <p className="text-sm text-muted-foreground">{t('booking.noteFiltered')}</p>
            ) : null}
          </output>
          <div className="flex flex-wrap justify-center gap-2">
            <RouterLink href="/app/lessons" className={buttonVariants({ variant: 'brand' })}>
              {t('booking.viewLessons')}
            </RouterLink>
            <Button
              type="button"
              variant="outline"
              onClick={() =>
                downloadLessonIcs({
                  id: done.lessonId,
                  startsAt: done.startsAt,
                  endsAt: done.endsAt,
                  title,
                  confirmed: done.status === 'confirmed',
                })
              }
            >
              <CalendarPlusIcon aria-hidden="true" />
              {t('lessonsPage.menu.calendar')}
            </Button>
            <RouterLink href="/app" className={buttonVariants({ variant: 'ghost' })}>
              {t('booking.backHome')}
            </RouterLink>
          </div>
        </Card>
      </FadeIn>
    );
  }

  const summary: SummaryData = {
    teacher: {
      name: teacher.displayName,
      photoUrl: teacher.photoUrl,
      id: teacher.userId,
      timeZone: teacher.timeZone,
    },
    kind,
    durationMin,
    language,
    startsAt,
    price,
    instant: teacher.instantBooking,
    balanceCents,
    returnHref,
  };
  const submit = <SubmitButton label={submitLabel} disabled={formState.isSubmitting || !ready} />;
  const failureText = failure
    ? t(`booking.errors.${failure}`, { defaultValue: t('booking.errors.UNKNOWN') })
    : null;

  return (
    <PageLayout
      layout="dashboard"
      className={cn(!isDesktop && 'pb-24')}
      rail={
        isDesktop ? (
          <>
            <BookingSummary data={summary} submit={submit} />
            {failureText ? (
              <p className="text-sm text-destructive" role="alert" data-testid="booking-error">
                {failureText}
              </p>
            ) : null}
          </>
        ) : undefined
      }
    >
      <div className="flex flex-col gap-4" data-testid="booking-panel">
        <Stepper
          label={t('booking.stepsLabel')}
          current={startsAt === undefined ? 1 : 2}
          steps={[
            { id: 'type', label: t('booking.steps.type') },
            { id: 'time', label: t('booking.steps.time') },
            { id: 'about', label: t('booking.steps.about', { name: teacher.displayName }) },
          ]}
        />
        <form id="booking-form" onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <StepCard index={1} done={stepsDone[0]!} title={t('booking.steps.type')}>
            <fieldset className="grid gap-2 sm:grid-cols-3">
              <legend className="sr-only">{t('booking.kind')}</legend>
              {kinds.map((k) => {
                const cardPrice =
                  k === 'package'
                    ? undefined
                    : priceOf(
                        k,
                        durations.includes(durationMin)
                          ? durationMin
                          : (durationsFor(k)[0] ?? durationMin),
                      );
                return (
                  <KindCard
                    key={k}
                    kind={k}
                    checked={kind === k}
                    onSelect={() => pickKind(k)}
                    title={
                      k === 'package'
                        ? t('booking.kinds.package', {
                            left: packageForDuration?.lessonsLeft ?? myPackages[0]?.lessonsLeft,
                          })
                        : t(`booking.kinds.${k}`)
                    }
                    description={t(`booking.kindNotes.${k}`)}
                    price={
                      cardPrice !== undefined ? (
                        <MoneyText cents={cardPrice} />
                      ) : (
                        t('booking.summary.fromPackage')
                      )
                    }
                  />
                );
              })}
            </fieldset>

            <div className="flex flex-wrap items-end gap-4">
              {durations.length > 1 ? (
                <div className="flex flex-col gap-1.5">
                  <span className="text-sm font-medium">{t('booking.duration')}</span>
                  <SegmentedControl
                    label={t('booking.duration')}
                    value={String(durationMin) as '25' | '50'}
                    options={durations.map((d) => ({
                      value: String(d) as '25' | '50',
                      label: t('booking.minutes', { count: d }),
                    }))}
                    onValueChange={(value) => pickDuration(Number(value) as 25 | 50)}
                  />
                </div>
              ) : null}
              {teacher.teachingLanguages.length > 1 ? (
                <Field className="w-48">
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
            </div>
          </StepCard>

          <StepCard index={2} done={stepsDone[1]!} title={t('booking.steps.time')}>
            <BookingTimes
              teacherId={teacher.userId as Id<'users'>}
              teacherName={teacher.displayName}
              teacherZone={teacher.timeZone}
              durationMin={durationMin}
              selected={startsAt ?? null}
              {...(slotFromLink !== undefined ? { initialSlot: slotFromLink } : {})}
              onSelect={(ms) => {
                setValue('startsAt', ms, { shouldValidate: true });
                setTimeError(null);
              }}
              onGone={onGone}
            />
            {timeError ? (
              <p className="text-sm text-destructive" role="alert" data-testid="booking-time-error">
                {t(`booking.errors.${timeError}`)}
              </p>
            ) : formState.errors.startsAt ? (
              <p className="text-sm text-destructive" role="alert">
                {t('booking.errors.chooseTime')}
              </p>
            ) : null}
          </StepCard>

          <StepCard
            index={3}
            done={false}
            title={t('booking.steps.about', { name: teacher.displayName })}
          >
            <div className="flex flex-col gap-2 rounded-xl bg-muted p-3">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">{t('booking.learningTitle')}</p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={() => setProfileOpen(true)}
                >
                  {t('home.learning.edit')}
                </Button>
              </div>
              {learning.length > 0 ? (
                <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm">
                  {learning.map((entry) => (
                    <li key={entry.language}>
                      <span className="font-medium">{names(entry.language)}</span>{' '}
                      <span className="text-muted-foreground">{entry.level}</span>
                    </li>
                  ))}
                </ul>
              ) : (
                <p className="text-sm text-muted-foreground">{t('home.learning.empty')}</p>
              )}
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
              {formState.errors.note ? (
                <FieldError>{t('booking.errors.noteLong')}</FieldError>
              ) : null}
            </Field>
            <p className="text-caption text-muted-foreground">{t('booking.recordingNotice')}</p>
          </StepCard>
        </form>

        <PackagePurchase teacher={teacher} />

        {!isDesktop ? (
          <>
            <BookingSummary data={summary} submit={null} />
            {failureText ? (
              <p className="text-sm text-destructive" role="alert" data-testid="booking-error">
                {failureText}
              </p>
            ) : null}
          </>
        ) : null}
      </div>

      {!isDesktop ? (
        <StickyActionBar>
          <div className="min-w-0 flex-1">
            <p className="truncate text-caption text-muted-foreground">
              {t('booking.summary.total')}
            </p>
            <p className="font-semibold">
              {price === undefined ? (
                '–'
              ) : kind === 'package' ? (
                t('booking.summary.fromPackage')
              ) : (
                <MoneyText cents={price} animate />
              )}
            </p>
          </div>
          <Button
            type="submit"
            form="booking-form"
            variant="brand"
            size="lg"
            disabled={formState.isSubmitting || !ready}
            data-testid="booking-submit"
          >
            {submitLabel}
          </Button>
        </StickyActionBar>
      ) : null}

      <Dialog open={profileOpen} onOpenChange={setProfileOpen}>
        <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-xl">
          <DialogHeader>
            <DialogTitle>{t('booking.learningTitle')}</DialogTitle>
          </DialogHeader>
          <LearningProfileForm
            initial={learning}
            submitLabel={t('settings.save')}
            onSaved={() => setProfileOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </PageLayout>
  );
}

/** The header of the booking page, shared by its loading, not-found and flow states. */
export function BookingHeader({
  teacherName,
  teacherId,
}: {
  teacherName: string;
  teacherId: string;
}) {
  const { t } = useTranslation('common');
  return (
    <PageHeader
      title={t('booking.pageTitle', { name: teacherName })}
      breadcrumb={
        <nav aria-label={t('teachers.profile.breadcrumb')} className="text-sm">
          <RouterLink
            href={`/teachers/${teacherId}`}
            className="rounded-sm text-brand-soft-foreground underline underline-offset-4 outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
          >
            {t('booking.backToProfile', { name: teacherName })}
          </RouterLink>
        </nav>
      }
    />
  );
}
