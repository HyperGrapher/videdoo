import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import {
  DEFAULT_CURRENCY_RATES,
  formatCredits,
  formatCurrency,
  formatDateTime,
} from '@videdoo/shared';
import { useCurrentUser } from '~/components/current-user';
import { useZoneOverride } from './zone-override';

/**
 * Formatting of money for the signed-in user: credits in their language, and amounts in their
 * display currency at the rates of the settings document. Amounts are credit cents.
 */
export function useMoney() {
  const { t, i18n } = useTranslation('common');
  const state = useCurrentUser();
  const signedIn = state.status === 'ready';
  // The policy needs an account; signed-out visitors see credits and the default rates.
  const policy = useQuery(api.settings.get, signedIn ? {} : 'skip');

  const locale = i18n.language;
  const currency = state.status === 'ready' ? state.user.displayCurrency : 'EUR';
  const override = useZoneOverride();
  const timeZone = override ?? (state.status === 'ready' ? state.user.timeZone : 'UTC');
  const rates = policy?.currencyRates ?? DEFAULT_CURRENCY_RATES;

  return {
    locale,
    currency,
    /** False for visitors without an account: they see credits only. */
    signedIn,
    policy,
    packsCredits: policy?.topUpPacksCredits,
    /** "25 credits", "1 credit". */
    credits: (cents: number) =>
      t('wallet.credits', {
        count: Math.abs(cents) / 100,
        amount: formatCredits(Math.abs(cents), locale),
      }),
    /** "€25", "₺1,250": the amount in the user's display currency. */
    inCurrency: (cents: number) => formatCurrency(cents, currency, locale, rates),
    dateTime: (utcMs: number) => formatDateTime(utcMs, timeZone, locale),
  };
}
