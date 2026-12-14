import { useTranslation } from 'react-i18next';
import { Card } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { useDelayedLoading } from '@videdoo/ui/hooks/use-delayed-loading';
import { cn } from '@videdoo/ui/lib/utils';
import { FadeIn } from '@videdoo/ui/motion';

/**
 * The loading rule of spec §11 in one place: while `loading`, nothing for 150 ms, then the
 * skeleton (announced once as "Loading"); when the data is there, the content fades in over
 * 150 ms. Each card wraps its own content in one of these, so there are no page spinners.
 */
export function Loadable({
  loading,
  skeleton,
  children,
  className,
}: {
  loading: boolean;
  skeleton: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  const { t } = useTranslation('common');
  const showSkeleton = useDelayedLoading(loading);
  if (loading) {
    return (
      <div data-slot="loadable" aria-busy="true" className={className}>
        {showSkeleton ? <span className="sr-only">{t('patterns.loading')}</span> : null}
        {/* During the first 150 ms the skeleton is invisible but keeps its space, so the card
            does not open at its header's height and then grow. */}
        <div aria-hidden="true" className={showSkeleton ? 'contents' : 'invisible contents'}>
          {skeleton}
        </div>
      </div>
    );
  }
  return <FadeIn className={className}>{children}</FadeIn>;
}

export function SkeletonPersonRow({ className }: { className?: string }) {
  return (
    <div data-slot="skeleton-person-row" className={cn('flex items-center gap-3', className)}>
      <Skeleton className="size-10 shrink-0 rounded-full" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3.5 w-2/5" />
        <Skeleton className="h-3 w-3/5" />
      </div>
    </div>
  );
}

/** A list row: a leading block, two text lines and a trailing pill. */
export function SkeletonRow({ className }: { className?: string }) {
  return (
    <div data-slot="skeleton-row" className={cn('flex items-center gap-3 py-2', className)}>
      <Skeleton className="size-9 shrink-0 rounded-lg" />
      <div className="flex flex-1 flex-col gap-1.5">
        <Skeleton className="h-3.5 w-1/2" />
        <Skeleton className="h-3 w-1/3" />
      </div>
      <Skeleton className="h-6 w-16 rounded-full" />
    </div>
  );
}

export function SkeletonStatTile({ className }: { className?: string }) {
  return (
    <Card size="sm" data-slot="skeleton-stat-tile" className={cn('gap-2 px-4', className)}>
      <Skeleton className="h-3 w-1/2" />
      <Skeleton className="h-7 w-2/5" />
      <Skeleton className="h-3 w-3/5" />
    </Card>
  );
}

/** A card with a title line and `rows` rows. */
export function SkeletonCard({ rows = 3, className }: { rows?: number; className?: string }) {
  return (
    <Card data-slot="skeleton-card" className={className}>
      <div className="flex flex-col gap-2 px-(--card-spacing)">
        <Skeleton className="h-4 w-1/3" />
        <Skeleton className="h-3 w-1/2" />
      </div>
      <div className="flex flex-col gap-1 px-(--card-spacing)">
        {Array.from({ length: rows }, (_, index) => (
          <SkeletonRow key={index} />
        ))}
      </div>
    </Card>
  );
}
