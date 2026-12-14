import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, usePaginatedQuery, useQuery } from 'convex/react';
import { ArrowRightIcon, InfoIcon, PlusIcon, ReceiptTextIcon } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { formatCurrency, type DisplayCurrency } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { Tabs, TabsList, TabsTrigger } from '@videdoo/ui/components/ui/tabs';
import { PageLayout } from '@videdoo/ui/app-shell';
import { cn } from '@videdoo/ui/lib/utils';
import { AnimatedNumber } from '@videdoo/ui/motion';
import {
  EmptyState,
  Loadable,
  PageHeader,
  SectionCard,
  SegmentedControl,
  StatTile,
  SuccessCheck,
} from '@videdoo/ui/patterns';
import { PackagesCard } from '~/components/packages-card';
import { RouterLink } from '~/components/router-link';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/app/wallet/')({
  validateSearch: (search: Record<string, unknown>) => {
    const added = Number(search['added']);
    return { added: Number.isFinite(added) && added > 0 ? added : undefined };
  },
  component: Wallet,
  staticData: { layout: 'dashboard' },
});

const CURRENCIES: DisplayCurrency[] = ['EUR', 'USD', 'TRY'];

type HistoryFilter = 'all' | 'lessons' | 'topups' | 'refunds';

/** The wallet (design spec §8.10): balance tiles and history; adding credits in the rail. */
function Wallet() {
  const { t } = useTranslation('common');
  const { added } = Route.useSearch();
  const money = useMoney();
  const updateSettings = useMutation(api.users.updateSettings);
  const rates = money.policy?.currencyRates;
  const rate = CURRENCIES.map((currency) =>
    formatCurrency(100, currency, money.locale, rates),
  ).join(' = ');

  return (
    <PageLayout
      layout="dashboard"
      rail={
        <>
          <AddCredits />
          <PackagesCard />
        </>
      }
    >
      <PageHeader
        title={t('wallet.title')}
        subtitle={t('wallet.subtitle', { rate })}
        actions={
          money.signedIn ? (
            <SegmentedControl
              label={t('wallet.currency')}
              size="sm"
              value={money.currency}
              onValueChange={(currency) => void updateSettings({ displayCurrency: currency })}
              options={CURRENCIES.map((currency) => ({ value: currency, label: currency }))}
            />
          ) : null
        }
      />
      {added ? (
        <output
          className="flex items-center gap-3 rounded-xl bg-success-soft p-3 text-sm text-success-soft-foreground"
          data-testid="top-up-done"
        >
          <SuccessCheck className="size-9 [&_svg]:size-5" />
          {t('wallet.topUpDone', { amount: money.credits(Math.round(added * 100)) })}
        </output>
      ) : null}
      <p className="flex items-start gap-2 rounded-xl bg-info-soft p-3 text-small text-info-soft-foreground">
        <InfoIcon className="mt-0.5 size-4 shrink-0" aria-hidden />
        {t('wallet.simulatedBanner')}
      </p>
      <Tiles added={added} />
      <History highlightFirst={added !== undefined} />
    </PageLayout>
  );
}

function Tiles({ added }: { added: number | undefined }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const summary = useQuery(api.wallet.summary);
  const overview = useQuery(api.wallet.overview);
  // After a top-up the balance rolls up from what it was.
  const [from, setFrom] = useState<number | null>(null);
  const balance = summary?.balanceCents;
  if (balance !== undefined && from === null) {
    setFrom(added ? Math.max(0, balance - Math.round(added * 100)) : balance);
  }
  const [rolled, setRolled] = useState(false);
  useEffect(() => {
    if (from === null || rolled) return;
    const timer = setTimeout(() => setRolled(true), 150);
    return () => clearTimeout(timer);
  }, [from, rolled]);

  const credits = (cents: number) => money.credits(cents);
  return (
    <Loadable
      loading={summary === undefined || overview === undefined}
      skeleton={
        <div className="grid gap-3 sm:grid-cols-3">
          {[0, 1, 2].map((index) => (
            <Skeleton key={index} className="h-[104px] rounded-xl" />
          ))}
        </div>
      }
    >
      {summary && overview ? (
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="flex flex-col rounded-xl bg-card px-4 py-3 ring-1 ring-foreground/10">
            <p className="text-small text-muted-foreground">{t('wallet.available')}</p>
            <p className="text-heading font-semibold" data-testid="wallet-balance">
              <AnimatedNumber
                value={rolled ? summary.balanceCents : (from ?? 0)}
                format={credits}
              />
            </p>
            <p className="text-small text-muted-foreground" data-testid="wallet-balance-currency">
              {t('wallet.approx', { amount: money.inCurrency(summary.balanceCents) })}
            </p>
          </div>
          <StatTile
            label={t('wallet.held')}
            value={overview.heldCents}
            format={credits}
            tone={overview.requestsWaiting > 0 ? 'warning' : undefined}
            sub={
              overview.requestsWaiting > 0
                ? t('wallet.requestsWaiting', { count: overview.requestsWaiting })
                : t('wallet.heldLessons', { count: overview.heldLessons })
            }
          />
          <StatTile
            label={t('wallet.inPackages')}
            value={overview.packagesCents}
            format={credits}
            sub={t('wallet.activePackages', { count: overview.activePackages })}
          />
        </div>
      ) : null}
    </Loadable>
  );
}

/** Pack chips that open the checkout with the amount chosen. */
function AddCredits() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const packs = money.packsCredits;
  return (
    <SectionCard title={t('wallet.addCredits')} description={t('wallet.addCreditsBody')}>
      {packs ? (
        <div className="flex flex-col gap-3">
          <ul className="grid grid-cols-2 gap-2">
            {packs.map((credits) => (
              <li key={credits}>
                <RouterLink
                  href={`/app/wallet/top-up?credits=${credits}`}
                  className="flex h-full flex-col rounded-lg border bg-card px-3 py-2.5 outline-none transition-colors hover:border-brand hover:bg-brand-soft focus-visible:ring-3 focus-visible:ring-ring/50"
                >
                  <span className="text-sm font-semibold">{money.credits(credits * 100)}</span>
                  <span className="text-caption text-muted-foreground">
                    {t('wallet.approx', { amount: money.inCurrency(credits * 100) })}
                  </span>
                </RouterLink>
              </li>
            ))}
          </ul>
          <RouterLink
            href="/app/wallet/top-up"
            className={cn(buttonVariants({ variant: 'brand' }), 'w-full')}
          >
            <PlusIcon aria-hidden />
            {t('wallet.addCredits')}
          </RouterLink>
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-2" aria-hidden>
          {[0, 1, 2, 3].map((index) => (
            <Skeleton key={index} className="h-14 rounded-lg" />
          ))}
        </div>
      )}
    </SectionCard>
  );
}

/** Rows per read of the history. */
const HISTORY_PAGE = 10;

function History({ highlightFirst }: { highlightFirst: boolean }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const [filter, setFilter] = useState<HistoryFilter>('all');
  const summary = useQuery(api.wallet.summary);
  const { results, status, loadMore } = usePaginatedQuery(
    api.wallet.history,
    filter === 'all' ? {} : { filter },
    { initialNumItems: HISTORY_PAGE },
  );
  // A tab filters each page after it is read, so a page can come back short or empty while older
  // matching rows exist: keep reading until the tab has a page's worth or the history ends.
  const searching =
    filter !== 'all' &&
    results.length < HISTORY_PAGE &&
    (status === 'CanLoadMore' || status === 'LoadingMore');
  useEffect(() => {
    if (searching && status === 'CanLoadMore') loadMore(HISTORY_PAGE);
  }, [searching, status, loadMore]);
  // The newest row glows for 2 s after a top-up (spec §8.10 "Motion").
  const [glow, setGlow] = useState(highlightFirst);
  useEffect(() => {
    if (!glow) return;
    const timer = setTimeout(() => setGlow(false), 2000);
    return () => clearTimeout(timer);
  }, [glow]);

  // The balance after each row, from today's balance back; only without a filter, which leaves gaps.
  const balances: (number | null)[] = [];
  if (filter === 'all' && summary) {
    let running = summary.balanceCents;
    for (const entry of results) {
      balances.push(running);
      running -= entry.amountCents;
    }
  }
  const describe = (entry: (typeof results)[number]) =>
    entry.teacherName
      ? t('wallet.history.withTeacher', {
          type: t(`wallet.types.${entry.type}`),
          name: entry.teacherName,
        })
      : t(`wallet.types.${entry.type}`);
  const signed = (cents: number) => `${cents < 0 ? '−' : '+'}${money.credits(cents)}`;
  const tone = (cents: number) => (cents < 0 ? 'text-foreground' : 'text-success-soft-foreground');

  return (
    <SectionCard title={t('wallet.history.title')}>
      <div className="-mx-1 overflow-x-auto px-1 pb-1">
        <Tabs value={filter} onValueChange={(value) => setFilter(value as HistoryFilter)}>
          <TabsList aria-label={t('wallet.history.filter')}>
            {(['all', 'lessons', 'topups', 'refunds'] as const).map((value) => (
              <TabsTrigger key={value} value={value}>
                {t(`wallet.history.tabs.${value}`)}
              </TabsTrigger>
            ))}
          </TabsList>
        </Tabs>
      </div>
      <Loadable
        loading={status === 'LoadingFirstPage' || (searching && results.length === 0)}
        skeleton={
          <div className="flex flex-col gap-3">
            {[0, 1, 2].map((index) => (
              <Skeleton key={index} className="h-10 w-full" />
            ))}
          </div>
        }
      >
        {results.length === 0 && status === 'Exhausted' ? (
          <div data-testid="wallet-history-empty">
            <EmptyState
              icon={ReceiptTextIcon}
              title={filter === 'all' ? t('wallet.history.empty') : t('wallet.history.emptyTab')}
              headingLevel={3}
            />
          </div>
        ) : results.length === 0 ? null : (
          <div data-testid="wallet-history">
            {/* Wider screens: a table. */}
            <table className="hidden w-full text-sm md:table">
              <thead>
                <tr className="border-b text-left text-caption text-muted-foreground">
                  <th scope="col" className="pb-2 font-medium">
                    {t('wallet.history.date')}
                  </th>
                  <th scope="col" className="pb-2 font-medium">
                    {t('wallet.history.description')}
                  </th>
                  <th scope="col" className="pb-2 text-right font-medium">
                    {t('wallet.history.amount')}
                  </th>
                  {filter === 'all' ? (
                    <th scope="col" className="pb-2 text-right font-medium">
                      {t('wallet.history.balance')}
                    </th>
                  ) : null}
                </tr>
              </thead>
              <tbody className="divide-y">
                {results.map((entry, index) => (
                  <tr
                    key={entry._id}
                    data-testid="wallet-entry"
                    className={cn(
                      'transition-colors duration-slow',
                      glow && index === 0 && 'bg-brand-soft',
                    )}
                  >
                    <td className="py-2.5 pr-3 whitespace-nowrap text-muted-foreground tabular-nums">
                      {money.dateTime(entry.createdAt)}
                    </td>
                    <td className="py-2.5 pr-3 font-medium">{describe(entry)}</td>
                    <td
                      className={cn(
                        'py-2.5 text-right font-medium whitespace-nowrap tabular-nums',
                        tone(entry.amountCents),
                      )}
                    >
                      {signed(entry.amountCents)}
                    </td>
                    {filter === 'all' ? (
                      <td className="py-2.5 pl-3 text-right whitespace-nowrap text-muted-foreground tabular-nums">
                        {balances[index] !== undefined && balances[index] !== null
                          ? money.credits(balances[index])
                          : ''}
                      </td>
                    ) : null}
                  </tr>
                ))}
              </tbody>
            </table>
            {/* Phones: a list. */}
            <ul className="divide-y md:hidden">
              {results.map((entry, index) => (
                <li
                  key={entry._id}
                  data-testid="wallet-entry"
                  className={cn(
                    'flex items-center justify-between gap-3 py-2.5 transition-colors duration-slow',
                    glow && index === 0 && 'bg-brand-soft',
                  )}
                >
                  <div className="min-w-0">
                    <p className="truncate text-sm font-medium">{describe(entry)}</p>
                    <p className="text-caption text-muted-foreground">
                      {money.dateTime(entry.createdAt)}
                    </p>
                  </div>
                  <p
                    className={cn(
                      'shrink-0 text-sm font-medium tabular-nums',
                      tone(entry.amountCents),
                    )}
                  >
                    {signed(entry.amountCents)}
                  </p>
                </li>
              ))}
            </ul>
          </div>
        )}
        {status === 'CanLoadMore' || status === 'LoadingMore' ? (
          <div className="mt-3">
            <Button
              variant="outline"
              size="sm"
              disabled={status === 'LoadingMore'}
              onClick={() => loadMore(HISTORY_PAGE)}
            >
              {t('wallet.history.loadMore')}
              <ArrowRightIcon aria-hidden />
            </Button>
          </div>
        ) : null}
      </Loadable>
    </SectionCard>
  );
}
