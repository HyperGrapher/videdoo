import { api } from '@videdoo/backend/api';
import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { SearchIcon, SlidersHorizontalIcon, UsersIcon, XIcon } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  creditsToCents,
  teacherSearchSchema,
  type TeacherSearchParams,
  TEACHER_SORTS,
} from '@videdoo/shared';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Input } from '@videdoo/ui/components/ui/input';
import {
  Sheet,
  SheetContent,
  SheetFooter,
  SheetHeader,
  SheetTitle,
} from '@videdoo/ui/components/ui/sheet';
import {
  AnimatePresence,
  AnimatedNumber,
  FadeIn,
  Stagger,
  StaggerItem,
  m,
} from '@videdoo/ui/motion';
import { EmptyState, PageHeader, SegmentedControl } from '@videdoo/ui/patterns';
import { BrowseFrame } from '~/components/browse-frame';
import { CardBoundary } from '~/components/card-boundary';
import { OptionSelect } from '~/components/option-select';
import { TeacherCard, TeacherCardSkeleton, cardBooking } from '~/components/teacher-card';
import { NextSlotsProvider } from '~/lib/use-next-slots';
import { useTrialGate } from '~/lib/use-trial';
import { TeacherFilters } from '~/components/teacher-filters';
import { useLanguageNames } from '~/lib/language-names';
import {
  type FilterKey,
  PAGE_SIZE,
  activeFilterKeys,
  withoutFilter,
  withoutFilters,
} from '~/lib/teacher-filters';
import { useMoney } from '~/lib/use-money';
import { formatZone, useViewerZone } from '~/lib/use-viewer-zone';

export const Route = createFileRoute('/teachers/')({
  validateSearch: (search: Record<string, unknown>) => teacherSearchSchema.parse(search),
  component: Teachers,
  staticData: { layout: 'filter' },
});

/** The text search: keeps `?q=`, typing updates it after a short pause and Enter at once. */
function SearchField({
  value,
  onSearch,
}: {
  value: string;
  onSearch: (text: string, replace: boolean) => void;
}) {
  const { t } = useTranslation('common');
  const [text, setText] = useState(value);
  // What this field last wrote to the address, so its own change is not taken for a new one.
  const written = useRef(value);
  useEffect(() => {
    if (value !== written.current) {
      written.current = value;
      setText(value);
    }
  }, [value]);
  useEffect(() => {
    if (text.trim() === written.current) return;
    const timer = setTimeout(() => {
      written.current = text.trim();
      onSearch(text.trim(), true);
    }, 350);
    return () => clearTimeout(timer);
  }, [text, onSearch]);

  return (
    <search className="relative">
      <form
        aria-label={t('teachers.searchLabel')}
        onSubmit={(event) => {
          event.preventDefault();
          written.current = text.trim();
          onSearch(text.trim(), false);
        }}
      >
        <SearchIcon
          aria-hidden="true"
          className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
        />
        <Input
          type="search"
          value={text}
          onChange={(event) => setText(event.target.value)}
          placeholder={t('teachers.qPlaceholder')}
          aria-label={t('teachers.searchLabel')}
          maxLength={100}
          className="h-10 pl-9"
        />
      </form>
    </search>
  );
}

/** The filters that are set, each a chip that removes it. */
function ActiveChips({
  search,
  onChange,
}: {
  search: TeacherSearchParams;
  onChange: (next: TeacherSearchParams) => void;
}) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const money = useMoney();
  const keys = activeFilterKeys(search);
  const label = (key: FilterKey): string => {
    switch (key) {
      case 'language':
        return names(search.language!);
      case 'type':
        return t(`teachers.types.${search.type!}`);
      case 'specialty':
        return t(`teachers.specialties.${search.specialty!}`);
      case 'speaks':
        return `${t('teachers.speaks')}: ${names(search.speaks!)}`;
      case 'minPrice':
        return t('teachers.priceFrom', { price: money.credits(creditsToCents(search.minPrice!)) });
      case 'maxPrice':
        return t('teachers.priceUpTo', { price: money.credits(creditsToCents(search.maxPrice!)) });
    }
  };
  if (keys.length === 0) return null;
  return (
    <ul aria-label={t('teachers.activeFilters')} className="flex flex-wrap items-center gap-2">
      <AnimatePresence initial={false}>
        {keys.map((key) => (
          <m.li
            key={key}
            layout="position"
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            transition={{ duration: 0.15 }}
          >
            <button
              type="button"
              aria-label={t('teachers.removeFilter', { filter: label(key) })}
              onClick={() => onChange(withoutFilter(search, key))}
              className="inline-flex h-8 items-center gap-1.5 rounded-full bg-brand-soft px-3 text-sm font-medium text-brand-soft-foreground outline-none transition-colors hover:bg-[color-mix(in_oklch,var(--brand-soft),var(--brand)_10%)] focus-visible:ring-3 focus-visible:ring-ring/50"
            >
              {label(key)}
              <XIcon aria-hidden="true" className="size-3.5" />
            </button>
          </m.li>
        ))}
      </AnimatePresence>
    </ul>
  );
}

function Teachers() {
  const { t, i18n } = useTranslation('common');
  const search = Route.useSearch();
  const navigate = useNavigate({ from: Route.fullPath });
  const names = useLanguageNames();
  const zone = useViewerZone();
  const [sheetOpen, setSheetOpen] = useState(false);
  const [shown, setShown] = useState(PAGE_SIZE);

  const setSearch = (next: TeacherSearchParams, replace = false) => {
    setShown(PAGE_SIZE);
    void navigate({ search: next, replace });
  };

  const fresh = useQuery(api.teachers.search, {
    q: search.q,
    language: search.language,
    type: search.type,
    specialty: search.specialty,
    speaks: search.speaks,
    minPriceCents: search.minPrice === undefined ? undefined : creditsToCents(search.minPrice),
    maxPriceCents: search.maxPrice === undefined ? undefined : creditsToCents(search.maxPrice),
    sort: search.sort,
  });
  // While a changed filter loads, the previous list stays (dimmed) instead of flashing a skeleton.
  const [last, setLast] = useState(fresh);
  if (fresh !== undefined && fresh !== last) setLast(fresh);
  const result = fresh ?? last;
  const stale = fresh === undefined && result !== undefined;

  const filterCount = activeFilterKeys(search).length;
  const title = search.language
    ? t('teachers.titleFor', { language: names(search.language) })
    : t('teachers.title');
  const total = result?.total ?? 0;
  const items = result?.items ?? [];
  const listKey = items.map((item) => item._id).join(',');
  // The cards' free-time chips are read together, for the length each card books (a trial first).
  const gate = useTrialGate();
  const slotRequests = items.slice(0, shown).map((teacher) => ({
    teacherId: teacher.userId,
    durationMin: cardBooking(gate.adjust(teacher)).length,
  }));

  const sortOptions = TEACHER_SORTS.map((value) => ({
    value,
    label: t(`teachers.sortsShort.${value}`),
  }));

  const filters = <TeacherFilters search={search} onChange={(next) => setSearch(next)} />;
  const sheetFilters = (
    <TeacherFilters search={search} onChange={(next) => setSearch(next)} idPrefix="sheet-f" />
  );

  return (
    <BrowseFrame wide>
      <div className="flex flex-col gap-4">
        <PageHeader
          title={title}
          subtitle={
            result ? (
              <output data-testid="teacher-count" data-count={total}>
                <AnimatedNumber value={total} format={(n) => String(n)} />{' '}
                {t('teachers.countNoun', { count: total })} ·{' '}
                {t('teachers.subtitle', { zone: formatZone(zone, i18n.language) })}
              </output>
            ) : (
              t('teachers.subtitle', { zone: formatZone(zone, i18n.language) })
            )
          }
        />
        <PageLayout
          layout="filter"
          aside={filters}
          asideLabel={t('teachers.filtersTitle')}
          // The column is in the server HTML too, so the first paint has the final layout; below
          // 1024 px the same filters open in a sheet.
          asideClassName="hidden lg:flex"
        >
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <div className="min-w-0 flex-1 basis-64">
                <SearchField
                  value={search.q ?? ''}
                  onSearch={(text, replace) =>
                    setSearch({ ...search, q: text === '' ? undefined : text }, replace)
                  }
                />
              </div>
              <Button
                type="button"
                variant="outline"
                size="lg"
                className="lg:hidden"
                onClick={() => setSheetOpen(true)}
              >
                <SlidersHorizontalIcon aria-hidden="true" />
                {filterCount > 0
                  ? t('teachers.filtersButtonCount', { count: filterCount })
                  : t('teachers.filtersButton')}
              </Button>
              <div className="hidden sm:block">
                <SegmentedControl
                  label={t('teachers.sortLabel')}
                  value={search.sort}
                  options={sortOptions}
                  onValueChange={(sort) => setSearch({ ...search, sort })}
                />
              </div>
              <div className="sm:hidden">
                <OptionSelect
                  id="f-sort"
                  aria-label={t('teachers.sortLabel')}
                  value={search.sort}
                  options={TEACHER_SORTS.map((value) => ({
                    value,
                    label: t(`teachers.sorts.${value}`),
                  }))}
                  onChange={(sort) => setSearch({ ...search, sort })}
                />
              </div>
            </div>
            <ActiveChips search={search} onChange={(next) => setSearch(next)} />
          </div>

          <CardBoundary>
            {result === undefined ? (
              <div aria-busy="true" className="flex flex-col gap-3">
                <span className="sr-only">{t('teachers.loadingList')}</span>
                <TeacherCardSkeleton />
                <TeacherCardSkeleton />
                <TeacherCardSkeleton />
              </div>
            ) : items.length === 0 ? (
              <Card data-testid="teachers-empty">
                <EmptyState
                  icon={UsersIcon}
                  size="inline"
                  headingLevel={2}
                  title={t('teachers.emptyTitle')}
                  body={t('teachers.empty')}
                  action={
                    <>
                      <ActiveChips search={search} onChange={(next) => setSearch(next)} />
                      {filterCount > 0 || search.q ? (
                        <Button
                          type="button"
                          variant="brand"
                          onClick={() => setSearch(withoutFilters({ ...search, q: undefined }))}
                        >
                          {t('teachers.clearAll')}
                        </Button>
                      ) : null}
                    </>
                  }
                />
              </Card>
            ) : (
              <div
                className={
                  stale
                    ? 'opacity-60 transition-opacity duration-fast'
                    : 'transition-opacity duration-fast'
                }
              >
                <FadeIn key={listKey}>
                  <NextSlotsProvider requests={slotRequests}>
                    <Stagger
                      as="ul"
                      className="flex flex-col gap-3"
                      aria-label={t('teachers.title')}
                    >
                      {items.slice(0, shown).map((teacher) => (
                        <StaggerItem as="li" key={teacher._id}>
                          <TeacherCard teacher={teacher} />
                        </StaggerItem>
                      ))}
                    </Stagger>
                  </NextSlotsProvider>
                </FadeIn>
                {items.length > shown ? (
                  <div className="mt-4 flex flex-col items-center gap-2">
                    <p className="text-sm text-muted-foreground">
                      {t('teachers.shownOf', { shown, total: items.length })}
                    </p>
                    <Button
                      type="button"
                      variant="outline"
                      size="lg"
                      data-testid="show-more"
                      onClick={() => setShown((n) => n + PAGE_SIZE)}
                    >
                      {t('teachers.showMore')}
                    </Button>
                  </div>
                ) : null}
              </div>
            )}
          </CardBoundary>
        </PageLayout>
      </div>

      <Sheet open={sheetOpen} onOpenChange={setSheetOpen}>
        <SheetContent side="bottom" className="max-h-[88dvh]">
          <SheetHeader>
            <SheetTitle>{t('teachers.filtersTitle')}</SheetTitle>
          </SheetHeader>
          <div className="min-h-0 flex-1 overflow-y-auto px-4 pb-4">{sheetFilters}</div>
          <SheetFooter className="border-t bg-card">
            <Button type="button" variant="brand" size="lg" onClick={() => setSheetOpen(false)}>
              {t('teachers.showTeachers', { count: total })}
            </Button>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </BrowseFrame>
  );
}
