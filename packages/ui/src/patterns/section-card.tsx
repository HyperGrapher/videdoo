import { useId } from 'react';
import { Card, CardContent, CardFooter } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';

/**
 * A titled card section (spec §5): title, description, a header action (usually a "See all"
 * link), the body and an optional footer. It is a `section` named by its title.
 */
export function SectionCard({
  title,
  description,
  action,
  footer,
  children,
  headingLevel = 2,
  className,
  contentClassName,
}: {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A link or button for the header, e.g. "See all". */
  action?: React.ReactNode;
  footer?: React.ReactNode;
  children?: React.ReactNode;
  headingLevel?: 2 | 3;
  className?: string;
  contentClassName?: string;
}) {
  const id = useId();
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
  return (
    <Card as="section" aria-labelledby={id} data-slot="section-card" className={className}>
      <div className="flex items-start justify-between gap-3 px-(--card-spacing)">
        <div className="flex min-w-0 flex-col gap-1">
          <Heading id={id} className="text-subheading">
            {title}
          </Heading>
          {description ? <p className="text-sm text-muted-foreground">{description}</p> : null}
        </div>
        {action ? <div className="shrink-0 text-sm">{action}</div> : null}
      </div>
      {children !== undefined ? (
        <CardContent className={cn('flex flex-col gap-3', contentClassName)}>
          {children}
        </CardContent>
      ) : null}
      {footer ? <CardFooter>{footer}</CardFooter> : null}
    </Card>
  );
}
