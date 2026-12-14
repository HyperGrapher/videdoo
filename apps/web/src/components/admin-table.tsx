import {
  ArrowDownIcon,
  ArrowUpIcon,
  ChevronsUpDownIcon,
  MoreHorizontalIcon,
  SearchIcon,
} from 'lucide-react';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuTrigger,
} from '@videdoo/ui/components/ui/dropdown-menu';
import { Input } from '@videdoo/ui/components/ui/input';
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

export type SortDirection = 'asc' | 'desc';

/**
 * Sorting of a table's rows on the page (the lists are already capped by the server): `columns`
 * says what each sortable column compares, `toggle` flips the direction of the sorted column or
 * sorts a new one ascending. Text compares by locale, numbers by value.
 */
export function useTableSort<T>(
  rows: T[],
  columns: Record<string, (row: T) => string | number>,
  initial?: { column: string; direction: SortDirection },
) {
  const [sort, setSort] = useState<{ column: string; direction: SortDirection } | null>(
    initial ?? null,
  );
  const sorted = useMemo(() => {
    const read = sort ? columns[sort.column] : undefined;
    if (!sort || !read) return rows;
    const sign = sort.direction === 'asc' ? 1 : -1;
    return [...rows].sort((a, b) => {
      const left = read(a);
      const right = read(b);
      return (
        sign *
        (typeof left === 'number' && typeof right === 'number'
          ? left - right
          : String(left).localeCompare(String(right)))
      );
    });
    // `columns` is a fresh object every render; the rows and the sort are what change the order.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, sort]);
  const toggle = (column: string) =>
    setSort((current) =>
      current?.column === column
        ? { column, direction: current.direction === 'asc' ? 'desc' : 'asc' }
        : { column, direction: 'asc' },
    );
  return { sorted, sort, toggle };
}

/** A column header that sorts: a button inside the `th`, with `aria-sort` on the header. */
export function SortableTh({
  column,
  sort,
  onToggle,
  children,
  className,
}: {
  column: string;
  sort: { column: string; direction: SortDirection } | null;
  onToggle: (column: string) => void;
  children: React.ReactNode;
  className?: string;
}) {
  const active = sort?.column === column ? sort.direction : null;
  const Icon =
    active === 'asc' ? ArrowUpIcon : active === 'desc' ? ArrowDownIcon : ChevronsUpDownIcon;
  return (
    <th
      scope="col"
      aria-sort={active === 'asc' ? 'ascending' : active === 'desc' ? 'descending' : 'none'}
      className={className}
    >
      <button
        type="button"
        onClick={() => onToggle(column)}
        className="-mx-1 inline-flex items-center gap-1 rounded-sm px-1 outline-none hover:text-foreground focus-visible:ring-3 focus-visible:ring-ring/50"
      >
        {children}
        <Icon
          aria-hidden="true"
          className={cn('size-3.5', active ? 'text-foreground' : 'opacity-50')}
        />
      </button>
    </th>
  );
}

/** The box above a table that narrows its rows as you type (the text is the caller's to match). */
export function TableSearch({
  value,
  onChange,
  label,
  className,
}: {
  value: string;
  onChange: (value: string) => void;
  label: string;
  className?: string;
}) {
  return (
    <div className={cn('relative w-full sm:w-72', className)}>
      <SearchIcon
        aria-hidden="true"
        className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground"
      />
      <Input
        type="search"
        value={value}
        onChange={(event) => onChange(event.target.value)}
        placeholder={label}
        aria-label={label}
        className="pl-8"
      />
    </div>
  );
}

/** "Actions for {name}": the row's secondary actions in a menu, so the row stays one line. */
export function RowActionsMenu({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" aria-label={label} />}>
        <MoreHorizontalIcon aria-hidden="true" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">{children}</DropdownMenuContent>
    </DropdownMenu>
  );
}

/** True when every word of `query` appears in one of the texts, ignoring case and accents. */
export function matchesQuery(query: string, ...texts: (string | null | undefined)[]): boolean {
  const fold = (text: string) => text.normalize('NFD').replace(/\p{M}/gu, '').toLocaleLowerCase();
  const words = fold(query).split(/\s+/).filter(Boolean);
  if (words.length === 0) return true;
  const haystack = fold(texts.filter(Boolean).join(' '));
  return words.every((word) => haystack.includes(word));
}
