import { formatCredits, formatCurrency, type CurrencyRates } from '@videdoo/shared';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';
import { AnimatedNumber } from '@videdoo/ui/motion';

type DisplayCurrency = Parameters<typeof formatCurrency>[1];

/**
 * Credits with the display-currency approximation: "42 credits · ≈ ₺2,100" (spec §5), in tabular
 * numbers. The amounts come from the shared money helpers; this only lays them out. Leave
 * `currency` out to show credits only (signed-out visitors).
 */
export function MoneyText({
  cents,
  currency,
  rates,
  animate = false,
  className,
}: {
  /** Integer credit cents; negative shows a minus. */
  cents: number;
  currency?: DisplayCurrency;
  rates?: CurrencyRates;
  /** Roll the credits when they change (wallet balance, booking total). */
  animate?: boolean;
  className?: string;
}) {
  const { t, i18n } = useTranslation('common');
  const locale = i18n.language;
  const credits = (value: number) =>
    `${value < 0 ? '-' : ''}${t('wallet.credits', {
      count: Math.abs(value) / 100,
      amount: formatCredits(Math.abs(value), locale),
    })}`;
  return (
    <span data-slot="money-text" className={cn('tabular-nums', className)}>
      {animate ? <AnimatedNumber value={cents} format={credits} /> : credits(cents)}
      {currency ? (
        <span className="text-muted-foreground">
          {' · '}
          {t('patterns.approx', { amount: formatCurrency(cents, currency, locale, rates) })}
        </span>
      ) : null}
    </span>
  );
}
