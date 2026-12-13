import { cn } from '@videdoo/ui/lib/utils';

/**
 * The page's main action pinned to the bottom on phones (spec §5: Book trial, Send request).
 * Hidden from 768 px, where the action sits in the page. It sits above the app's tab bar unless
 * `aboveTabBar` is false (public pages have none). Leave room for it at the end of the page.
 */
export function StickyActionBar({
  children,
  aboveTabBar = true,
  className,
}: {
  children: React.ReactNode;
  aboveTabBar?: boolean;
  className?: string;
}) {
  return (
    <div
      data-slot="sticky-action-bar"
      className={cn(
        'fixed inset-x-0 z-30 flex items-center gap-3 border-t bg-card/95 px-4 py-3 shadow-lg backdrop-blur supports-backdrop-filter:bg-card/80 md:hidden',
        aboveTabBar
          ? 'bottom-[calc(4rem+env(safe-area-inset-bottom))]'
          : 'bottom-0 pb-[calc(0.75rem+env(safe-area-inset-bottom))]',
        className,
      )}
    >
      {children}
    </div>
  );
}
