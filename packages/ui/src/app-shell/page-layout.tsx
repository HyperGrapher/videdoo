import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';

/**
 * Page layouts (spec §3.3):
 * - `feed`: one column, max 680 px (lists, settings).
 * - `wide`: one column, max 1200 px.
 * - `dashboard`: main column + 340 px right rail (sticky); the rail goes under the main column below 1024 px.
 * - `filter`: 260 px filter column (sticky) + results; the column goes above the results below 1024 px
 *   (the pages turn it into a sheet in their own phase).
 * - `two-pane`: 320 px list + detail; pages show one pane at a time below 768 px.
 */
export type PageLayoutName = 'feed' | 'wide' | 'dashboard' | 'filter' | 'two-pane';

/** Today's `contentWidth` values map onto the new layouts. */
export function layoutFromContentWidth(width: 'narrow' | 'wide' | undefined): PageLayoutName {
  return width === 'wide' ? 'wide' : 'feed';
}

/** The shell's content container: 680 px for feeds, 1200 px for everything else. */
export function containerClass(layout: PageLayoutName): string {
  return cn('mx-auto w-full', layout === 'feed' ? 'max-w-[680px]' : 'max-w-[1200px]');
}

interface PageLayoutProps {
  layout: PageLayoutName;
  /** Dashboard: the right rail. */
  rail?: React.ReactNode;
  /** Filter: the filter column. Two-pane: the list. */
  aside?: React.ReactNode;
  /** Name of the aside landmark (filter or list); the rail is "Side panels". */
  asideLabel?: string;
  /** Extra classes for the aside, e.g. `hidden lg:flex` when a page shows it in a sheet on phones. */
  asideClassName?: string;
  className?: string;
  children: React.ReactNode;
}

const stack = 'flex min-w-0 flex-col gap-4';

/** Arranges a page's columns. No rail or aside given, no empty landmark. */
export function PageLayout({
  layout,
  rail,
  aside,
  asideLabel,
  asideClassName,
  className,
  children,
}: PageLayoutProps) {
  const { t } = useTranslation('common');
  if (layout === 'dashboard' && rail) {
    return (
      <div className={cn('grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]', className)}>
        <div className={stack}>{children}</div>
        <aside aria-label={t('shell.rightRail')} className={cn(stack, 'lg:sticky lg:top-[76px]')}>
          {rail}
        </aside>
      </div>
    );
  }
  if ((layout === 'filter' || layout === 'two-pane') && aside) {
    return (
      <div
        className={cn(
          'grid items-start gap-6',
          layout === 'filter'
            ? 'lg:grid-cols-[260px_minmax(0,1fr)]'
            : 'md:grid-cols-[320px_minmax(0,1fr)]',
          className,
        )}
      >
        <aside
          aria-label={asideLabel}
          className={cn(
            stack,
            layout === 'filter'
              ? 'lg:sticky lg:top-[76px] lg:max-h-[calc(100dvh-92px)] lg:overflow-y-auto'
              : 'md:sticky md:top-[76px]',
            asideClassName,
          )}
        >
          {aside}
        </aside>
        <div className={stack}>{children}</div>
      </div>
    );
  }
  return <div className={cn(stack, className)}>{children}</div>;
}
