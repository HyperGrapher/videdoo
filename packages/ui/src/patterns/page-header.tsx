import { cn } from '@videdoo/ui/lib/utils';

/**
 * The top of a page (spec §5): an optional breadcrumb, the h1, a subtitle (date and time zone,
 * counts) and actions on the right. On phones the actions wrap under the title.
 */
export function PageHeader({
  title,
  subtitle,
  actions,
  breadcrumb,
  className,
}: {
  title: React.ReactNode;
  subtitle?: React.ReactNode;
  actions?: React.ReactNode;
  /** A `nav` with links, rendered above the title. */
  breadcrumb?: React.ReactNode;
  className?: string;
}) {
  return (
    <header data-slot="page-header" className={cn('flex flex-col gap-2', className)}>
      {breadcrumb}
      <div className="flex flex-wrap items-end justify-between gap-x-4 gap-y-3">
        <div className="flex min-w-0 flex-col gap-1">
          <h1 className="text-title text-balance">{title}</h1>
          {subtitle ? <p className="text-sm text-muted-foreground">{subtitle}</p> : null}
        </div>
        {actions ? <div className="flex flex-wrap items-center gap-2">{actions}</div> : null}
      </div>
    </header>
  );
}
