import { useTranslation } from 'react-i18next';
import { PACKAGE_SIZES, packageDiscountKey, type LessonPrices } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';
import { MoneyText, SectionCard, SegmentedControl } from '@videdoo/ui/patterns';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import type { TeacherCardData } from '~/components/teacher-card';
import { bookingHref } from '~/lib/booking-link';
import { useMoney } from '~/lib/use-money';

type Teacher = TeacherCardData & { packageDiscounts: Record<string, number | undefined> };
/** What the card needs: the pricing page's preview has prices but no profile card yet. */
type RailTeacher = Pick<Teacher, 'prices' | 'offersTrial' | 'packageDiscounts'> &
  Partial<Pick<Teacher, '_id' | 'userId'>>;

/** The lengths the teacher offers, for the 25 / 50 switch. */
export function offeredLengths(prices: LessonPrices): (25 | 50)[] {
  return ([25, 50] as const).filter(
    (length) => prices[`lesson${length}`] !== undefined || prices[`trial${length}`] !== undefined,
  );
}

/** The kind a link from the profile starts the booking page with at a length. */
export function profileKind(
  teacher: Pick<TeacherCardData, 'offersTrial' | 'prices'>,
  length: 25 | 50,
) {
  return teacher.offersTrial && teacher.prices[`trial${length}`] !== undefined
    ? ('trial' as const)
    : ('single' as const);
}

/**
 * The booking card of the profile (spec §8.3): length switch, the prices at that length (they roll
 * when it changes), package chips, the booking buttons, a message button and the policy note.
 */
export function BookingRail({
  teacher,
  length,
  onLengthChange,
  canMessage,
  preview = false,
}: {
  teacher: RailTeacher;
  length: 25 | 50;
  onLengthChange: (length: 25 | 50) => void;
  canMessage: boolean;
  /** Read-only, as on the pricing page: the buttons do nothing and there is no message button. */
  preview?: boolean;
}) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const lengths = offeredLengths(teacher.prices);
  const trial = teacher.offersTrial ? teacher.prices[`trial${length}`] : undefined;
  const single = teacher.prices[`lesson${length}`];
  const packages = PACKAGE_SIZES.flatMap((size) => {
    const discount = teacher.packageDiscounts[packageDiscountKey(size)];
    return discount ? [{ size, discount }] : [];
  });
  // A trial at the other length is still a trial the button can book.
  const otherTrialLength = length === 25 ? 50 : 25;
  const trialLength: 25 | 50 | undefined =
    trial !== undefined
      ? length
      : teacher.offersTrial && teacher.prices[`trial${otherTrialLength}`] !== undefined
        ? otherTrialLength
        : undefined;

  return (
    <Card
      as="section"
      aria-labelledby="rail-title"
      className="gap-4"
      data-testid={preview ? 'pricing-preview' : 'booking-panel'}
    >
      <div className="flex flex-col gap-3 px-(--card-spacing)">
        <h2 id="rail-title" className="text-subheading">
          {t('teachers.profile.bookTitle')}
        </h2>
        {lengths.length > 1 ? (
          <SegmentedControl
            label={t('teachers.profile.lengthLabel')}
            value={String(length) as '25' | '50'}
            options={lengths.map((value) => ({
              value: String(value) as '25' | '50',
              label: t('booking.minutes', { count: value }),
            }))}
            onValueChange={(value) => onLengthChange(Number(value) as 25 | 50)}
            className="w-full [&>*]:flex-1"
          />
        ) : null}
        <dl className="flex flex-col gap-2" data-testid="teacher-prices">
          {trial !== undefined ? (
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-sm">{t(`teachers.profile.trial${length}`)}</dt>
              <dd className="text-right font-semibold">
                <MoneyText cents={trial} animate />
              </dd>
            </div>
          ) : null}
          {single !== undefined ? (
            <div className="flex items-baseline justify-between gap-2">
              <dt className="text-sm">{t(`teachers.profile.lesson${length}`)}</dt>
              <dd className="text-right font-semibold">
                <MoneyText cents={single} animate />
                {money.signedIn ? (
                  <span className="block text-caption font-normal text-muted-foreground">
                    {t('patterns.approx', { amount: money.inCurrency(single) })}
                  </span>
                ) : null}
              </dd>
            </div>
          ) : null}
        </dl>
      </div>

      {packages.length > 0 ? (
        <div className="flex flex-col gap-2 border-t px-(--card-spacing) pt-4">
          <h3 className="text-sm font-medium">{t('teachers.profile.packages')}</h3>
          <ul className="flex flex-wrap gap-2">
            {packages.map(({ size, discount }) => (
              <li key={size}>
                {preview || teacher._id === undefined ? (
                  <span className="inline-flex h-8 items-center rounded-full border bg-card px-3 text-sm font-medium tabular-nums">
                    {t('teachers.profile.packageChip', { count: size, discount })}
                  </span>
                ) : (
                  <RouterLink
                    href={bookingHref(teacher._id, { length }, 'packages')}
                    className="inline-flex h-8 items-center rounded-full border bg-card px-3 text-sm font-medium tabular-nums outline-none transition-colors duration-fast hover:bg-brand-soft hover:text-brand-soft-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    {t('teachers.profile.packageChip', { count: size, discount })}
                  </RouterLink>
                )}
              </li>
            ))}
          </ul>
          <p className="text-caption text-muted-foreground">{t('teachers.profile.packagesNote')}</p>
        </div>
      ) : null}

      <div className="flex flex-col gap-2 px-(--card-spacing)">
        {trialLength !== undefined ? (
          preview || teacher._id === undefined ? (
            <Button variant="brand" size="lg" className="w-full" disabled>
              {t('teachers.profile.bookTrial')}
            </Button>
          ) : (
            <RouterLink
              href={bookingHref(teacher._id, { kind: 'trial', length: trialLength })}
              className={cn(buttonVariants({ variant: 'brand', size: 'lg' }), 'w-full')}
              data-testid="book-trial"
            >
              {t('teachers.profile.bookTrial')}
            </RouterLink>
          )
        ) : null}
        {single !== undefined ? (
          preview || teacher._id === undefined ? (
            <Button
              variant={trialLength !== undefined ? 'outline' : 'brand'}
              size="lg"
              className="w-full"
              disabled
            >
              {t('teachers.profile.bookLesson')}
            </Button>
          ) : (
            <RouterLink
              href={bookingHref(teacher._id, { kind: 'single', length })}
              className={cn(
                buttonVariants({
                  variant: trialLength !== undefined ? 'outline' : 'brand',
                  size: 'lg',
                }),
                'w-full',
              )}
              data-testid="book-lesson"
            >
              {t('teachers.profile.bookLesson')}
            </RouterLink>
          )
        ) : null}
        {canMessage && !preview && teacher.userId !== undefined ? (
          <MessageButton userId={teacher.userId} area="app" variant="ghost" className="w-full" />
        ) : null}
        <p className="pt-1 text-caption text-muted-foreground">{t('teachers.profile.policy')}</p>
      </div>
    </Card>
  );
}

/** Lessons taught, attendance, recordings on time and the month the teacher joined. */
export function StatsCard({ teacher }: { teacher: TeacherCardData }) {
  const { t, i18n } = useTranslation('common');
  const { stats } = teacher;
  const since = new Intl.DateTimeFormat(i18n.language, { month: 'long', year: 'numeric' }).format(
    teacher.registeredAt,
  );
  const percent = (value: number) => `${Math.round(value * 100)}%`;
  const rows: [string, string][] = [
    [t('teachers.profile.statLessons'), String(stats.lessonsTaught)],
    ...(stats.lessonsTaught > 0
      ? ([
          [t('teachers.profile.statAttendance'), percent(stats.attendanceRate)],
          [t('teachers.profile.statOnTime'), percent(stats.onTimeUploadRate)],
        ] as [string, string][])
      : []),
    [t('teachers.profile.statSince'), since],
  ];
  return (
    <SectionCard title={t('teachers.profile.statsTitle')}>
      <dl className="flex flex-col gap-2 text-sm">
        {rows.map(([label, value]) => (
          <div key={label} className="flex items-baseline justify-between gap-2">
            <dt className="text-muted-foreground">{label}</dt>
            <dd className="font-medium tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
    </SectionCard>
  );
}
