import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { PageHeader } from '@videdoo/ui/patterns';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Stars } from '~/components/star-rating';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/admin/reviews')({
  component: AdminReviews,
  staticData: { layout: 'wide' },
});

function AdminReviews() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const reviews = useQuery(api.reviews.adminList);
  const setHidden = useMutation(api.reviews.setHidden);
  return (
    <>
      <PageHeader title={t('adminReviews.title')} subtitle={t('adminReviews.intro')} />
      {reviews === undefined ? (
        <output className="text-muted-foreground">{t('auth.loading')}</output>
      ) : reviews.length === 0 ? (
        <p data-testid="reviews-empty">{t('adminReviews.empty')}</p>
      ) : (
        <ul className="flex max-w-3xl flex-col gap-3" data-testid="admin-reviews">
          {reviews.map((review) => (
            <li key={review.id}>
              <Card data-testid="admin-review" data-status={review.status}>
                <CardContent className="flex flex-wrap items-start justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <p className="flex flex-wrap items-center gap-2">
                      <Stars value={review.stars} />
                      <span className="text-sm font-medium">
                        {t('adminReviews.about', {
                          student: review.studentName,
                          teacher: review.teacherName,
                        })}
                      </span>
                      <Badge variant={review.status === 'visible' ? 'secondary' : 'outline'}>
                        {t(`adminReviews.status.${review.status}`)}
                      </Badge>
                    </p>
                    <p className="whitespace-pre-line text-sm">{review.body}</p>
                    <p className="text-xs text-muted-foreground">
                      {money.dateTime(review.createdAt)}
                    </p>
                  </div>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={() =>
                      void setHidden({
                        reviewId: review.id as Id<'reviews'>,
                        hidden: review.status === 'visible',
                      })
                    }
                    data-testid="toggle-review"
                  >
                    {t(review.status === 'visible' ? 'adminReviews.hide' : 'adminReviews.show')}
                  </Button>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
