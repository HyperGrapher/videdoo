import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { WalletIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCredits } from '@videdoo/shared';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

/** The student's balance in the top bar, linking to the wallet. */
export function WalletBadge() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const summary = useQuery(api.wallet.summary);

  return (
    <RouterLink
      href="/app/wallet"
      aria-label={t('wallet.balanceLabel', {
        amount: summary ? money.credits(summary.balanceCents) : t('wallet.loading'),
      })}
      className="hidden h-9 items-center gap-1.5 rounded-full bg-muted px-3 text-sm font-medium tabular-nums outline-none hover:bg-accent focus-visible:ring-3 focus-visible:ring-ring/50 sm:inline-flex"
      data-testid="wallet-badge"
    >
      <WalletIcon aria-hidden="true" className="size-4" />
      <span aria-hidden="true">
        {summary ? formatCredits(summary.balanceCents, money.locale) : '…'}
      </span>
    </RouterLink>
  );
}
