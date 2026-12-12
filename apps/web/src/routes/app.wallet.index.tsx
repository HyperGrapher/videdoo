import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { usePaginatedQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';
import { BalanceCard } from '~/components/wallet-card';
import { RouterLink } from '~/components/router-link';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/app/wallet/')({
  validateSearch: (search: Record<string, unknown>) => {
    const added = Number(search['added']);
    return { added: Number.isFinite(added) && added > 0 ? added : undefined };
  },
  component: Wallet,
});

function Wallet() {
  const { t } = useTranslation('common');
  const { added } = Route.useSearch();
  const money = useMoney();

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('wallet.title')}</h1>
      {added ? (
        <output className="block rounded-lg border bg-brand-soft p-3 text-sm text-brand-soft-foreground">
          {t('wallet.topUpDone', { amount: money.credits(Math.round(added * 100)) })}
        </output>
      ) : null}
      <BalanceCard onWalletPage />
      <Packs />
      <History />
    </>
  );
}

function Packs() {
  const { t } = useTranslation('common');
  const money = useMoney();
  if (!money.packsCredits) return null;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('wallet.addCredits')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('wallet.addCreditsBody')}</p>
        <ul className="grid gap-2 sm:grid-cols-2">
          {money.packsCredits.map((credits) => (
            <li key={credits}>
              <RouterLink
                href={`/app/wallet/top-up?credits=${credits}`}
                className={cn(
                  buttonVariants({ variant: 'outline' }),
                  'h-auto w-full justify-between px-3 py-3',
                )}
              >
                <span className="font-medium">{money.credits(credits * 100)}</span>
                <span className="text-muted-foreground">{money.inCurrency(credits * 100)}</span>
              </RouterLink>
            </li>
          ))}
        </ul>
      </CardContent>
    </Card>
  );
}

function History() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const { results, status, loadMore } = usePaginatedQuery(
    api.wallet.history,
    {},
    { initialNumItems: 10 },
  );

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('wallet.history.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {status === 'LoadingFirstPage' ? (
          <p className="text-sm text-muted-foreground">{t('wallet.loading')}</p>
        ) : results.length === 0 ? (
          <p className="text-sm text-muted-foreground" data-testid="wallet-history-empty">
            {t('wallet.history.empty')}
          </p>
        ) : (
          <ul className="divide-y" data-testid="wallet-history">
            {results.map((entry) => (
              <li key={entry._id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="text-sm font-medium">{t(`wallet.types.${entry.type}`)}</p>
                  <p className="text-xs text-muted-foreground">{money.dateTime(entry.createdAt)}</p>
                </div>
                <p className="shrink-0 text-sm font-medium tabular-nums">
                  {entry.amountCents < 0 ? '−' : '+'}
                  {money.credits(entry.amountCents)}
                </p>
              </li>
            ))}
          </ul>
        )}
        {status === 'CanLoadMore' || status === 'LoadingMore' ? (
          <div>
            <Button
              variant="outline"
              disabled={status === 'LoadingMore'}
              onClick={() => loadMore(10)}
            >
              {t('wallet.history.loadMore')}
            </Button>
          </div>
        ) : null}
      </CardContent>
    </Card>
  );
}
