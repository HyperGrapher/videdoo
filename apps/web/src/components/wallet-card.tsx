import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

/** Balance, shown in credits and in the user's display currency. Used on the home page and the wallet. */
export function BalanceCard({ onWalletPage = false }: { onWalletPage?: boolean }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const summary = useQuery(api.wallet.summary);

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('wallet.balance')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <div>
          <p className="text-3xl font-semibold tabular-nums" data-testid="wallet-balance">
            {summary ? money.credits(summary.balanceCents) : t('wallet.loading')}
          </p>
          {summary ? (
            <p className="text-sm text-muted-foreground" data-testid="wallet-balance-currency">
              {t('wallet.approx', { amount: money.inCurrency(summary.balanceCents) })}
            </p>
          ) : null}
        </div>
        <div className="flex flex-wrap gap-2">
          <RouterLink href="/app/wallet/top-up" className={buttonVariants()}>
            {t('wallet.addCredits')}
          </RouterLink>
          {onWalletPage ? null : (
            <RouterLink href="/app/wallet" className={buttonVariants({ variant: 'outline' })}>
              {t('wallet.openWallet')}
            </RouterLink>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
