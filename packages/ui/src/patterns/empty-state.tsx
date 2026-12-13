import { AlertTriangleIcon, type LucideIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { cn } from '@videdoo/ui/lib/utils';

type StateSize = 'inline' | 'page';

interface StateProps {
  icon: LucideIcon;
  title: React.ReactNode;
  body?: React.ReactNode;
  /** The one action: a link or button. */
  action?: React.ReactNode;
  /** `inline` sits inside a card; `page` fills a page and its title is the h1. */
  size?: StateSize;
  /** Heading level of an inline state (default h3, inside a card section). */
  headingLevel?: 2 | 3;
  tone?: 'brand' | 'danger';
  className?: string;
}

function StateShape({
  icon: Icon,
  title,
  body,
  action,
  size = 'inline',
  headingLevel = 3,
  tone = 'brand',
  className,
  slot,
}: StateProps & { slot: string }) {
  const Heading = size === 'page' ? 'h1' : headingLevel === 2 ? 'h2' : 'h3';
  return (
    <div
      data-slot={slot}
      data-size={size}
      className={cn(
        'flex flex-col items-center text-center',
        size === 'page' ? 'mx-auto max-w-md gap-3 py-16' : 'gap-2 px-4 py-8',
        className,
      )}
    >
      <span
        aria-hidden="true"
        className={cn(
          'grid place-items-center rounded-full',
          size === 'page' ? 'mb-1 size-16' : 'size-12',
          tone === 'danger'
            ? 'bg-destructive-soft text-destructive-soft-foreground'
            : 'bg-brand-soft text-brand-soft-foreground',
        )}
      >
        <Icon className={size === 'page' ? 'size-7' : 'size-5'} />
      </span>
      <Heading className={size === 'page' ? 'text-heading' : 'text-subheading'}>{title}</Heading>
      {body ? <p className="max-w-prose text-sm text-muted-foreground">{body}</p> : null}
      {action ? <div className="mt-2 flex flex-wrap justify-center gap-2">{action}</div> : null}
    </div>
  );
}

/** Nothing here yet (spec §11): one sentence and one action. Every list has one. */
export function EmptyState(props: StateProps) {
  return <StateShape slot="empty-state" {...props} />;
}

/**
 * Something failed to load (spec §11). Same shape as `EmptyState`, with Retry. Inside a card for
 * a query that can fail on its own; page size for the route error page.
 */
export function ErrorState({
  icon = AlertTriangleIcon,
  onRetry,
  retryLabel,
  action,
  ...props
}: Omit<StateProps, 'icon' | 'tone'> & {
  icon?: LucideIcon;
  onRetry?: () => void;
  retryLabel?: string;
}) {
  const { t } = useTranslation('common');
  return (
    <StateShape
      slot="error-state"
      tone="danger"
      icon={icon}
      action={
        onRetry || action ? (
          <>
            {onRetry ? (
              <Button variant="brand" onClick={onRetry}>
                {retryLabel ?? t('patterns.retry')}
              </Button>
            ) : null}
            {action}
          </>
        ) : undefined
      }
      {...props}
    />
  );
}
