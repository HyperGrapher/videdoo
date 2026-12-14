import { useTranslation } from 'react-i18next';
import { SegmentedControl } from '@videdoo/ui/patterns';
import { cn } from '@videdoo/ui/lib/utils';
import { useDensity, type Density } from '~/lib/admin-density';

export function DensityToggle() {
  const { t } = useTranslation('common');
  const [density, setDensity] = useDensity();
  return (
    <SegmentedControl
      label={t('admin.density.label')}
      value={density}
      onValueChange={(next) => setDensity(next as Density)}
      options={[
        { value: 'comfortable', label: t('admin.density.comfortable') },
        { value: 'compact', label: t('admin.density.compact') },
      ]}
    />
  );
}

/**
 * A data table for the admin pages: a sticky header, row hover and a density that the toggle
 * sets. The wrapper scrolls on its own so the header stays put; give it a `caption` (screen
 * readers) and put `data-testid` on the table.
 */
export function AdminTable({
  caption,
  children,
  className,
  ...rest
}: {
  caption: string;
  children: React.ReactNode;
  className?: string;
} & React.TableHTMLAttributes<HTMLTableElement>) {
  const [density] = useDensity();
  return (
    <div className="max-h-[70vh] overflow-auto rounded-xl border bg-card">
      <table
        data-density={density}
        className={cn(
          'w-full border-collapse text-left text-sm',
          '[&_th]:sticky [&_th]:top-0 [&_th]:z-10 [&_th]:border-b [&_th]:bg-card [&_th]:px-3 [&_th]:text-xs [&_th]:font-medium [&_th]:text-muted-foreground',
          '[&_td]:px-3 [&_tbody_tr]:border-b [&_tbody_tr:last-child]:border-0',
          '[&_tbody_tr]:transition-colors [&_tbody_tr:hover]:bg-muted/60',
          density === 'compact' ? '[&_td]:py-1 [&_th]:py-1.5' : '[&_td]:py-3 [&_th]:py-2.5',
          className,
        )}
        {...rest}
      >
        <caption className="sr-only">{caption}</caption>
        {children}
      </table>
    </div>
  );
}
