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
import { PersonAvatar, RatingStars } from '@videdoo/ui/patterns';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { StarIcon } from 'lucide-react';
import { StarRating } from '~/components/star-rating';
import { errorCode } from '~/lib/errors';

interface PublicReview {
  id: string;
  stars: number;
  body: string;
  studentName: string;
  createdAt: number;
}

/** A list of public reviews, newest first. */
export function ReviewList({
  reviews,
  emptyText,
}: {
  reviews: PublicReview[];
  /** Shown when there are none; the default is "No reviews yet." */
  emptyText?: string;
}) {
  const { t, i18n } = useTranslation('common');
  if (reviews.length === 0) {
    return (
      <p className="text-sm text-muted-foreground" data-testid="no-reviews">
        {emptyText ?? t('reviews.none')}
      </p>
    );
  }
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' });
  return (
    <ul className="flex flex-col divide-y" data-testid="review-list">
      {reviews.map((review) => (
        <li key={review.id} className="flex gap-3 py-4 first:pt-0 last:pb-0" data-testid="review">
          <PersonAvatar person={{ id: review.id, name: review.studentName }} size="sm" />
          <div className="flex min-w-0 flex-1 flex-col gap-1">
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
              <p className="text-sm font-medium">{review.studentName}</p>
              <time
                dateTime={new Date(review.createdAt).toISOString()}
                className="text-caption text-muted-foreground"
              >
                {date.format(review.createdAt)}
              </time>
            </div>
            <RatingStars value={review.stars} />
            {review.body ? <p className="mt-1 text-sm whitespace-pre-line">{review.body}</p> : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

/** How many ratings each star count has, as bars that grow when they scroll into view. */
function Distribution({ counts, total }: { counts: number[]; total: number }) {
  const { t, i18n } = useTranslation('common');
  const percent = new Intl.NumberFormat(i18n.language, { style: 'percent' });
  return (
    <ul className="flex flex-1 flex-col justify-center gap-2" data-testid="rating-distribution">
      {[5, 4, 3, 2, 1].map((stars) => {
        const count = counts[stars - 1] ?? 0;
        const share = total === 0 ? 0 : count / total;
        return (
          <li key={stars} className="flex items-center gap-2.5 text-sm">
            <span className="sr-only">{t('reviews.distributionRow', { stars, count })}</span>
            <span
              aria-hidden="true"
              className="inline-flex w-7 shrink-0 items-center justify-end gap-0.5 tabular-nums"
            >
              {stars}
              <StarIcon className="size-3 fill-warning text-warning" />
            </span>
            <span aria-hidden="true" className="h-2 flex-1 overflow-hidden rounded-full bg-muted">
              <m.span
                className="block h-full origin-left rounded-full bg-warning"
                style={{ width: `${share * 100}%` }}
                initial={{ scaleX: 0 }}
                whileInView={{ scaleX: 1 }}
                viewport={{ once: true }}
                transition={{ duration: 0.5, ease: [0.22, 1, 0.36, 1] }}
              />
            </span>
            <span
              aria-hidden="true"
              className="w-10 shrink-0 text-right text-caption text-muted-foreground tabular-nums"
            >
              {percent.format(share)}
            </span>
          </li>
        );
      })}
    </ul>
  );
}

function DistributionSkeleton() {
  return (
    <div aria-hidden="true" className="flex flex-1 flex-col justify-center gap-2">
      {[5, 4, 3, 2, 1].map((stars) => (
        <div key={stars} className="flex h-5 items-center gap-2.5">
          <Skeleton className="h-3 w-7" />
          <Skeleton className="h-2 flex-1 rounded-full" />
          <Skeleton className="h-3 w-10" />
        </div>
      ))}
    </div>
  );
}

function ReviewSkeleton() {
  return (
    <div aria-hidden="true" className="flex gap-3">
      <Skeleton className="size-8 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-2 pt-1">
        <Skeleton className="h-3.5 w-32" />
        <Skeleton className="h-3 w-20" />
        <Skeleton className="h-3.5 w-full" />
      </div>
    </div>
  );
}

/** The average as a big number with its stars, beside the 1 to 5 star bars (spec §8.3 and §9.8). */
export function RatingSummary({
  ratingAvg,
  ratingCount,
  counts,
  total,
}: {
  ratingAvg: number;
  ratingCount: number;
  /** How many ratings each star count has; undefined while it loads. */
  counts: number[] | undefined;
  total: number;
}) {
  const { t, i18n } = useTranslation('common');
  return (
    <div className="grid gap-4 sm:grid-cols-[minmax(0,180px)_minmax(0,1fr)] sm:gap-6">
      <div className="flex flex-col items-center justify-center gap-1.5 rounded-xl bg-muted/50 p-4 text-center">
        <p className="text-display leading-none tabular-nums" data-testid="rating-average">
          {new Intl.NumberFormat(i18n.language, {
            minimumFractionDigits: 1,
            maximumFractionDigits: 1,
          }).format(ratingAvg)}
        </p>
        <RatingStars value={ratingAvg} size="md" />
        <p className="text-caption text-muted-foreground">
          {t('reviews.ratingCount', { count: ratingCount })}
        </p>
      </div>
      {counts === undefined ? (
        <DistributionSkeleton />
      ) : (
        <Distribution counts={counts} total={total} />
      )}
    </div>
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
  const { t } = useTranslation('common');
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
          <RatingSummary
            ratingAvg={ratingAvg}
            ratingCount={ratingCount}
            counts={distribution?.counts}
            total={distribution?.total ?? ratingCount}
          />
        ) : null}
        {reviews === undefined ? (
          <div className="flex flex-col gap-4">
            <span className="sr-only">{t('teachers.loading')}</span>
            <ReviewSkeleton />
          </div>
        ) : (
          <ReviewList
            reviews={shown}
            emptyText={ratingCount > 0 ? t('reviews.noneWritten') : undefined}
          />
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
