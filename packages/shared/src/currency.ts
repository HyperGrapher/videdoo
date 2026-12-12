import { CENTS_PER_CREDIT, assertCents } from './money';
import { DISPLAY_CURRENCIES, type DisplayCurrency } from './user';

/** Units of each display currency that equal 1 credit. Admin-editable; defaults in policy.ts. */
export type CurrencyRates = Record<DisplayCurrency, number>;

/** 1 EUR = 1 credit, 1 USD = 1 credit, 50 TRY = 1 credit (decision 21). */
export const DEFAULT_CURRENCY_RATES: CurrencyRates = { EUR: 1, USD: 1, TRY: 50 };

/**
 * Credit cents to the smallest unit of the display currency (cents, kuruş), rounded to the nearest.
 * One credit cent is `rate` hundredths of the currency unit. For display only.
 */
export function toCurrencyMinorUnits(
  cents: number,
  currency: DisplayCurrency,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): number {
  assertCents(cents);
  return Math.round(cents * rates[currency]);
}

/** Display currency back to credit cents (used to price a top-up pack in the user's currency). */
export function fromCurrencyMinorUnits(
  minorUnits: number,
  currency: DisplayCurrency,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): number {
  return Math.round(minorUnits / rates[currency]);
}

function numberFormat(locale: string, minFraction: number, maxFraction: number) {
  return new Intl.NumberFormat(locale, {
    minimumFractionDigits: minFraction,
    maximumFractionDigits: maxFraction,
  });
}

/** "25" or "12.5" in the locale: whole credits without decimals, otherwise up to 2. */
export function formatCredits(cents: number, locale: string): string {
  assertCents(Math.abs(cents), 'amount');
  const whole = cents % CENTS_PER_CREDIT === 0;
  return numberFormat(locale, whole ? 0 : 2, whole ? 0 : 2).format(cents / CENTS_PER_CREDIT);
}

/** "₺1,250" or "€12.50": whole amounts without decimals, otherwise two. */
export function formatCurrency(
  cents: number,
  currency: DisplayCurrency,
  locale: string,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): string {
  const minor = toCurrencyMinorUnits(Math.abs(cents), currency, rates);
  const whole = minor % 100 === 0;
  const text = new Intl.NumberFormat(locale, {
    style: 'currency',
    currency,
    // ₺ in English too (the default would print "TRY 500").
    currencyDisplay: 'narrowSymbol',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(minor / 100);
  return cents < 0 ? `-${text}` : text;
}

/** The amount in every display currency, e.g. for "20 credits (€20 · $20 · ₺1,000)". */
export function formatInAllCurrencies(
  cents: number,
  locale: string,
  rates: CurrencyRates = DEFAULT_CURRENCY_RATES,
): string {
  return DISPLAY_CURRENCIES.map((currency) => formatCurrency(cents, currency, locale, rates)).join(
    ' · ',
  );
}
