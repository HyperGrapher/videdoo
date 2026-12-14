import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { m } from '@videdoo/ui/motion';
import { RatingStars } from '@videdoo/ui/patterns';
import { StarRating, Stars } from '~/components/star-rating';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

interface PublicReview {
  id: string;
  stars: number;
  body: string;
  studentName: string;
  createdAt: number;
}

/** A list of public reviews, newest first. */
export function ReviewList({ reviews }: { reviews: PublicReview[] }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  if (reviews.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="no-reviews">
        {t('reviews.none')}
      </p>
    );
  }
  return (
    <ul className="flex flex-col gap-4" data-testid="review-list">
      {reviews.map((review) => (
        <li key={review.id} className="flex flex-col gap-1" data-testid="review">
          <div className="flex flex-wrap items-center gap-2">
            <Stars value={review.stars} />
            <span className="text-sm font-medium">{review.studentName}</span>
            <span className="text-xs text-muted-foreground">
              {money.dateTime(review.createdAt)}
            </span>
          </div>
          {review.body ? <p className="whitespace-pre-line text-sm">{review.body}</p> : null}
        </li>
      ))}
    </ul>
  );
}

/** How many ratings each star count has, as bars that grow when they scroll into view. */
function Distribution({ counts, total }: { counts: number[]; total: number }) {
  const { t } = useTranslation('common');
  return (
    <ul className="flex flex-1 flex-col gap-1.5" data-testid="rating-distribution">
      {[5, 4, 3, 2, 1].map((stars) => {
        const count = counts[stars - 1] ?? 0;
        return (
          <li key={stars} className="flex items-center gap-2 text-sm">
            <span className="sr-only">{t('reviews.distributionRow', { stars, count })}</span>
            <span aria-hidden="true" className="w-3 text-right tabular-nums">
              {stars}
            </span>
            <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <m.span
                className="block h-full origin-left rounded-full bg-brand"
                style={{ width: total === 0 ? 0 : `${(count / total) * 100}%` }}
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
            <span aria-hidden="true" className="w-6 text-right text-muted-foreground tabular-nums">
              {count}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

const SHOWN_REVIEWS = 3;

/**
 * The teacher's reviews on the profile page (spec §8.3): the average with the 1 to 5 star bars,
 * the first three public reviews with "Show all", and the form for a student who has had 3 lessons.
 */
export function TeacherReviews({
  teacherUserId,
  canReview,
  ratingAvg,
  ratingCount,
}: {
  teacherUserId: Id<'users'>;
  canReview: boolean;
  ratingAvg: number;
  ratingCount: number;
}) {
  const { t, i18n } = useTranslation('common');
  const reviews = useQuery(api.reviews.listForTeacher, { teacherId: teacherUserId });
  const distribution = useQuery(api.reviews.distribution, { teacherId: teacherUserId });
  const [all, setAll] = useState(false);
  const shown = reviews === undefined ? [] : all ? reviews : reviews.slice(0, SHOWN_REVIEWS);
  return (
    <Card data-testid="reviews-card" as="section" aria-labelledby="reviews-title">
      <div className="px-(--card-spacing)">
        <h2 id="reviews-title" className="text-subheading">
          {t('reviews.title')}
        </h2>
      </div>
      <CardContent className="flex flex-col gap-5">
        {ratingCount > 0 ? (
          <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:gap-8">
            <div className="flex flex-col items-start gap-1">
              <p className="text-display tabular-nums" data-testid="rating-average">
                {new Intl.NumberFormat(i18n.language, { maximumFractionDigits: 1 }).format(
                  ratingAvg,
                )}
              </p>
              <RatingStars value={ratingAvg} size="md" />
              <p className="text-sm text-muted-foreground">
                {t('reviews.ratingCount', { count: ratingCount })}
              </p>
            </div>
            <Distribution counts={distribution?.counts ?? [0, 0, 0, 0, 0]} total={ratingCount} />
          </div>
        ) : null}
        {reviews === undefined ? (
          <output className="text-muted-foreground">{t('teachers.loading')}</output>
        ) : (
          <ReviewList reviews={shown} />
        )}
        {reviews !== undefined && reviews.length > SHOWN_REVIEWS ? (
          <Button
            type="button"
            variant="outline"
            className="self-start"
            aria-expanded={all}
            onClick={() => setAll((value) => !value)}
          >
            {all ? t('reviews.showFewer') : t('reviews.showAll', { count: reviews.length })}
          </Button>
        ) : null}
        {canReview ? <WriteReview teacherUserId={teacherUserId} /> : null}
      </CardContent>
    </Card>
  );
}

const reviewSchema = z.object({ body: z.string().trim().max(1000) });
type ReviewForm = z.infer<typeof reviewSchema>;

function WriteReview({ teacherUserId }: { teacherUserId: Id<'users'> }) {
  const { t } = useTranslation('common');
  const mine = useQuery(api.reviews.myReview, { teacherId: teacherUserId });
  if (!mine) return null;
  if (!mine.canWrite) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="review-locked">
        {t('reviews.needLessons', { needed: mine.needed, done: mine.completed })}
      </p>
    );
  }
  return <ReviewFormFields teacherUserId={teacherUserId} mine={mine} />;
}

type MyReview = NonNullable<ReturnType<typeof useQuery<typeof api.reviews.myReview>>>;

/** Mounted once the student's own review is known, so the fields start from it. */
function ReviewFormFields({ teacherUserId, mine }: { teacherUserId: Id<'users'>; mine: MyReview }) {
  const { t } = useTranslation('common');
  const write = useMutation(api.reviews.writeReview);
  const saved = mine.review;
  const [stars, setStars] = useState<number | null>(saved?.stars ?? null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);
  const { register, handleSubmit } = useForm<ReviewForm>({
    resolver: zodResolver(reviewSchema),
    defaultValues: { body: saved?.body ?? '' },
  });
  return (
    <form
      className="flex flex-col gap-3 border-t pt-4"
      data-testid="review-form"
      onSubmit={handleSubmit(async (values) => {
        setMessage(null);
        if (stars === null) {
          setMessage({ kind: 'error', text: t('reviews.pickStars') });
          return;
        }
        try {
          await write({ teacherId: teacherUserId, stars, body: values.body });
          setMessage({ kind: 'ok', text: t('reviews.saved') });
        } catch (e) {
          const code = errorCode(e) ?? 'UNKNOWN';
          setMessage({
            kind: 'error',
            text: t(`reviews.errors.${code}`, { defaultValue: t('lessons.errors.UNKNOWN') }),
          });
        }
      })}
    >
      <h3 className="text-sm font-medium">{t(saved ? 'reviews.edit' : 'reviews.write')}</h3>
      <StarRating value={stars} onChange={setStars} label={t('reviews.starsLabel')} />
      <Field>
        <FieldLabel htmlFor="review-body">{t('reviews.body')}</FieldLabel>
        <Textarea id="review-body" rows={4} maxLength={mine.maxChars} {...register('body')} />
        <p className="text-xs text-muted-foreground">{t('reviews.hint')}</p>
      </Field>
      {saved?.status === 'hidden' ? (
        <p className="text-sm text-muted-foreground">{t('reviews.hidden')}</p>
      ) : null}
      {message ? (
        <p
          className={message.kind === 'error' ? 'text-sm text-destructive' : 'text-sm'}
          role={message.kind === 'error' ? 'alert' : 'status'}
          data-testid="review-message"
        >
          {message.text}
        </p>
      ) : null}
      <div>
        <Button type="submit" size="sm" data-testid="review-submit">
          {t('reviews.submit')}
        </Button>
      </div>
    </form>
  );
}
