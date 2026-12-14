import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { StarIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import {
  EmptyState,
  FilterChips,
  Loadable,
  PageHeader,
  SectionCard,
  SkeletonCard,
} from '@videdoo/ui/patterns';
import { RatingSummary, ReviewList } from '~/components/teacher-reviews';

export const Route = createFileRoute('/teach/reviews')({
  component: TeacherReviewsPage,
  staticData: { layout: 'feed' },
});

/**
 * The teacher's ratings and reviews (spec §9.8): the summary with the star bars, chips to look at
 * one star count, and the public reviews.
 */
function TeacherReviewsPage() {
  const { t } = useTranslation('common');
  const summary = useQuery(api.reviews.teacherSummary);
  const [stars, setStars] = useState<number | undefined>();

  const reviews = summary?.reviews ?? [];
  const shown = stars === undefined ? reviews : reviews.filter((review) => review.stars === stars);
  const nothing = summary !== undefined && summary.ratingCount === 0 && reviews.length === 0;

  return (
    <PageLayout layout="feed">
      <PageHeader title={t('reviews.teacherTitle')} subtitle={t('reviews.teacherIntro')} />
      <Loadable
        loading={summary === undefined}
        skeleton={
          <div className="flex flex-col gap-4">
            <SkeletonCard rows={4} />
            <SkeletonCard rows={3} />
          </div>
        }
        className="flex flex-col gap-4"
      >
        {summary && nothing ? (
          <Card data-testid="no-reviews">
            <EmptyState
              icon={StarIcon}
              headingLevel={2}
              title={t('reviews.emptyTitle')}
              body={t('reviews.emptyBody')}
            />
          </Card>
        ) : summary ? (
          <>
            {summary.ratingAvg !== null ? (
              <Card data-testid="ratings-summary">
                <CardContent>
                  <RatingSummary
                    ratingAvg={summary.ratingAvg}
                    ratingCount={summary.ratingCount}
                    counts={summary.distribution}
                    total={summary.ratingCount}
                  />
                </CardContent>
              </Card>
            ) : null}
            <SectionCard
              title={t('reviews.title')}
              action={
                reviews.length > 0 ? (
                  <FilterChips
                    label={t('reviews.filterLabel')}
                    multiple={false}
                    value={stars === undefined ? [] : [String(stars)]}
                    onValueChange={(next) => setStars(next[0] ? Number(next[0]) : undefined)}
                    options={[5, 4, 3, 2, 1].map((count) => ({
                      value: String(count),
                      label: t('ratings.stars', { count }),
                      count: reviews.filter((review) => review.stars === count).length,
                    }))}
                  />
                ) : undefined
              }
            >
              <ReviewList
                reviews={shown}
                emptyText={
                  reviews.length === 0
                    ? t('reviews.noneWritten')
                    : t('reviews.noneAtStars', { count: stars })
                }
              />
            </SectionCard>
          </>
        ) : null}
      </Loadable>
    </PageLayout>
  );
}
