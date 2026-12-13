import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { WalletIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';
import { formatCredits } from '@videdoo/shared';
import { useMoney } from '~/lib/use-money';
import { RouterLink } from './router-link';

/** The student's balance pill in the top bar (≥ 1024 px), linking to the wallet; marked while on it. */
export function WalletBadge({ active = false }: { active?: boolean }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const summary = useQuery(api.wallet.summary);

  return (
    <RouterLink
      href="/app/wallet"
      aria-label={t('wallet.balanceLabel', {
        amount: summary ? money.credits(summary.balanceCents) : t('wallet.loading'),
      })}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'inline-flex h-10 items-center gap-2 rounded-full px-3.5 text-sm font-semibold tabular outline-none transition-[background-color,transform] duration-fast active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50',
        active
          ? 'bg-brand-soft text-brand-soft-foreground'
          : 'bg-muted text-foreground hover:bg-[color-mix(in_oklch,var(--muted),var(--foreground)_6%)]',
      )}
      data-testid="wallet-badge"
    >
      <WalletIcon aria-hidden="true" className="size-4 text-brand-emphasis" strokeWidth={1.75} />
      <span aria-hidden="true">
        {summary ? formatCredits(summary.balanceCents, money.locale) : '…'}
      </span>
    </RouterLink>
  );
}
