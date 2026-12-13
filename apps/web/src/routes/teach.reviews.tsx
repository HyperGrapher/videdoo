import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { ReviewList } from '~/components/teacher-reviews';
import { Stars } from '~/components/star-rating';

export const Route = createFileRoute('/teach/reviews')({ component: TeacherReviewsPage });

function TeacherReviewsPage() {
  const { t } = useTranslation('common');
  const summary = useQuery(api.reviews.teacherSummary);
  if (summary === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  const max = Math.max(1, ...summary.distribution);
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('reviews.teacherTitle')}</h1>
      <p className="text-sm text-muted-foreground">{t('reviews.teacherIntro')}</p>
      <Card data-testid="ratings-summary">
        <CardHeader>
          <CardTitle>
            <h2>{t('reviews.summary')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-3">
          {summary.ratingAvg === null ? (
            <p className="text-muted-foreground" data-testid="no-ratings">
              {t('reviews.noRatings')}
            </p>
          ) : (
            <>
              <p className="flex items-center gap-2">
                <Stars value={summary.ratingAvg} />
                <span className="font-medium" data-testid="rating-average">
                  {summary.ratingAvg.toFixed(1)}
                </span>
                <span className="text-sm text-muted-foreground">
                  {t('reviews.ratingCount', { count: summary.ratingCount })}
                </span>
              </p>
              <ul className="flex flex-col gap-1">
                {[5, 4, 3, 2, 1].map((stars) => {
                  const count = summary.distribution[stars - 1] ?? 0;
                  return (
                    <li key={stars} className="flex items-center gap-2 text-sm">
                      <span className="w-14 shrink-0">{t('ratings.stars', { count: stars })}</span>
                      <progress
                        className="h-2 flex-1 [&::-moz-progress-bar]:bg-primary [&::-webkit-progress-bar]:rounded-full [&::-webkit-progress-bar]:bg-muted [&::-webkit-progress-value]:rounded-full [&::-webkit-progress-value]:bg-primary"
                        value={count}
                        max={max}
                        aria-label={t('ratings.stars', { count: stars })}
                      />
                      <span className="w-6 text-right tabular-nums">{count}</span>
                    </li>
                  );
                })}
              </ul>
            </>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('reviews.title')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <ReviewList reviews={summary.reviews} />
        </CardContent>
      </Card>
    </>
  );
}
