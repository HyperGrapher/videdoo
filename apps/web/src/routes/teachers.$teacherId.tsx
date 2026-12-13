import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import {
  packagePrice,
  PACKAGE_SIZES,
  packageDiscountKey,
  type LessonPrices,
} from '@videdoo/shared';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { BookingPanel } from '~/components/booking-panel';
import { BrowseFrame } from '~/components/browse-frame';
import { useCurrentUser } from '~/components/current-user';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import { Stars } from '~/components/star-rating';
import { TeacherPhoto } from '~/components/teacher-card';
import { TeacherReviews } from '~/components/teacher-reviews';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/teachers/$teacherId')({ component: TeacherProfile });

const LESSONS = [
  { key: 'lesson25', minutes: 25 },
  { key: 'lesson50', minutes: 50 },
  { key: 'trial25', minutes: 25 },
  { key: 'trial50', minutes: 50 },
] as const satisfies readonly { key: keyof LessonPrices; minutes: number }[];

function TeacherProfile() {
  const { t } = useTranslation('common');
  const { teacherId } = Route.useParams();
  const teacher = useQuery(api.teachers.get, { teacherId });
  const names = useLanguageNames();
  const money = useMoney();
  const current = useCurrentUser();

  if (teacher === undefined) {
    return (
      <BrowseFrame>
        <output className="text-muted-foreground">{t('teachers.loading')}</output>
      </BrowseFrame>
    );
  }
  if (teacher === null) {
    return (
      <BrowseFrame>
        <Card data-testid="teacher-not-found">
          <CardHeader>
            <CardTitle>
              <h1>{t('teachers.profile.notFoundTitle')}</h1>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{t('teachers.profile.notFoundBody')}</p>
            <RouterLink href="/teachers" className={buttonVariants({ variant: 'outline' })}>
              {t('teachers.profile.back')}
            </RouterLink>
          </CardContent>
        </Card>
      </BrowseFrame>
    );
  }

  const level = (code: string) => t(`teachers.levels.${code}`);
  const teaches = teacher.teachingLanguages.map((l) => `${names(l.code)} (${level(l.level)})`);
  const speaks = teacher.spokenLanguages.map((l) => `${names(l.code)} (${level(l.level)})`);
  const priceRows = LESSONS.filter(({ key }) => teacher.prices[key] !== undefined);
  const packages = PACKAGE_SIZES.flatMap((size) => {
    const discount = teacher.packageDiscounts[packageDiscountKey(size)];
    if (!discount) return [];
    return (['lesson25', 'lesson50'] as const).flatMap((key) => {
      const unit = teacher.prices[key];
      if (unit === undefined) return [];
      const { priceCents } = packagePrice(unit, size, discount);
      return [
        {
          id: `${size}-${key}`,
          text: t('teachers.profile.packageLine', {
            count: size,
            minutes: key === 'lesson25' ? 25 : 50,
            discount,
            price: money.credits(priceCents),
          }),
        },
      ];
    });
  });

  const canMessage =
    current.status === 'ready' &&
    current.user.roles.includes('student') &&
    current.user._id !== teacher.userId;

  return (
    <BrowseFrame>
      <div>
        <RouterLink
          href="/teachers"
          className="text-sm text-brand-soft-foreground underline underline-offset-4"
        >
          {t('teachers.profile.back')}
        </RouterLink>
      </div>
      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row">
          <TeacherPhoto
            url={teacher.photoUrl}
            name={teacher.displayName}
            className="size-32 shrink-0 rounded-xl"
          />
          <div className="flex flex-col gap-2">
            <h1 className="text-2xl font-semibold tracking-tight" data-testid="teacher-name">
              {teacher.displayName}
            </h1>
            <p className="text-muted-foreground">{teacher.headline}</p>
            <div className="flex flex-wrap gap-2">
              <Badge variant={teacher.type === 'professional' ? 'default' : 'secondary'}>
                {t(`teachers.types.${teacher.type}`)}
              </Badge>
              {teacher.specialties.map((s) => (
                <Badge key={s} variant="outline">
                  {t(`teachers.specialties.${s}`)}
                </Badge>
              ))}
            </div>
            <p className="text-sm text-muted-foreground">
              {t('teachers.profile.stats')}: {teacher.stats.lessonsTaught}
              {teacher.stats.ratingCount === 0 ? ` · ${t('teachers.profile.noRatings')}` : ''}
            </p>
            {teacher.stats.ratingCount > 0 ? (
              <p className="flex items-center gap-2 text-sm" data-testid="teacher-rating">
                <Stars value={teacher.stats.ratingAvg} />
                <span>
                  {teacher.stats.ratingAvg.toFixed(1)} ({teacher.stats.ratingCount})
                </span>
              </p>
            ) : null}
            {canMessage ? (
              <div className="flex flex-wrap items-center gap-2">
                <MessageButton userId={teacher.userId} area="app" />
              </div>
            ) : null}
          </div>
        </CardContent>
      </Card>

      <div className="grid gap-4 lg:grid-cols-[1fr_20rem]">
        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>{t('teachers.profile.video')}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent>
              {teacher.introVideoUrl ? (
                // oxlint-disable-next-line jsx-a11y/media-has-caption -- uploaded intro video; captions are not collected yet (docs/progress/M3.md)
                <video
                  controls
                  preload="metadata"
                  src={teacher.introVideoUrl}
                  aria-label={t('teachers.profile.videoLabel', { name: teacher.displayName })}
                  className="w-full rounded-lg bg-muted"
                />
              ) : null}
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>{t('teachers.profile.about')}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-4">
              <p className="whitespace-pre-line">{teacher.about}</p>
              <dl className="grid gap-2 text-sm sm:grid-cols-[auto_1fr]">
                <dt className="font-medium">{t('teachers.profile.teachesLabel')}</dt>
                <dd>{teaches.join(', ')}</dd>
                {speaks.length > 0 ? (
                  <>
                    <dt className="font-medium">{t('teachers.profile.speaksLabel')}</dt>
                    <dd>{speaks.join(', ')}</dd>
                  </>
                ) : null}
              </dl>
            </CardContent>
          </Card>
          <TeacherReviews teacherUserId={teacher.userId} canReview={canMessage} />
        </div>

        <div className="flex flex-col gap-4">
          <Card>
            <CardHeader>
              <CardTitle>
                <h2>{t('teachers.profile.prices')}</h2>
              </CardTitle>
            </CardHeader>
            <CardContent className="flex flex-col gap-3">
              <dl className="flex flex-col gap-2" data-testid="teacher-prices">
                {priceRows.map(({ key }) => (
                  <div key={key} className="flex items-baseline justify-between gap-2">
                    <dt className="text-sm">{t(`teachers.profile.${key}`)}</dt>
                    <dd className="text-right font-semibold tabular-nums">
                      {money.credits(teacher.prices[key] ?? 0)}
                      {money.signedIn ? (
                        <span className="block text-xs font-normal text-muted-foreground">
                          {money.inCurrency(teacher.prices[key] ?? 0)}
                        </span>
                      ) : null}
                    </dd>
                  </div>
                ))}
              </dl>
              {packages.length > 0 ? (
                <div>
                  <h3 className="mb-1 text-sm font-medium">{t('teachers.profile.packages')}</h3>
                  <ul className="flex flex-col gap-1 text-sm text-muted-foreground">
                    {packages.map((p) => (
                      <li key={p.id}>{p.text}</li>
                    ))}
                  </ul>
                </div>
              ) : null}
            </CardContent>
          </Card>
          <BookingPanel teacher={teacher} />
        </div>
      </div>
    </BrowseFrame>
  );
}
