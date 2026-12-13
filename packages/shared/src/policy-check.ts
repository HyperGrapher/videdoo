import type { PolicySettings } from './policy';

/** One thing wrong with a settings value: where it is and why. */
export interface PolicyProblem {
  /** Dotted path of the value, e.g. `commissionBp.single`. */
  path: string;
  reason: 'not_a_number' | 'not_whole' | 'negative' | 'too_large' | 'order' | 'list' | 'rate';
}

function walk(value: unknown, path: string, visit: (path: string, number: number) => void) {
  if (typeof value === 'number') visit(path, value);
  else if (Array.isArray(value)) value.forEach((item, i) => walk(item, `${path}[${i}]`, visit));
  else if (value && typeof value === 'object') {
    for (const [key, item] of Object.entries(value))
      walk(item, path ? `${path}.${key}` : key, visit);
  }
}

/**
 * Checks a whole settings document before it is saved. Every number must be a whole, non-negative
 * number (display rates excepted), basis points are at most 10 000, percents at most 100, and the
 * few values that depend on each other (a price range, the top-up packs, the payout minimum) make
 * sense together. Returns the problems; empty means it can be saved.
 */
export function checkPolicy(policy: PolicySettings): PolicyProblem[] {
  const problems: PolicyProblem[] = [];
  const add = (path: string, reason: PolicyProblem['reason']) => problems.push({ path, reason });

  walk(policy, '', (path, number) => {
    if (path.startsWith('currencyRates.')) {
      if (!Number.isFinite(number) || number <= 0) add(path, 'rate');
      return;
    }
    if (!Number.isFinite(number)) return add(path, 'not_a_number');
    if (!Number.isInteger(number)) return add(path, 'not_whole');
    if (number < 0) return add(path, 'negative');
    const leaf = path.split('.').pop() ?? '';
    if ((leaf.endsWith('Bp') || path.startsWith('commissionBp.')) && number > 10_000) {
      add(path, 'too_large');
    }
    if (leaf.endsWith('Pct') && number > 100) add(path, 'too_large');
  });

  for (const type of ['professional', 'community'] as const) {
    const limit = policy.priceLimitsCents[type];
    if (limit.min < 100) add(`priceLimitsCents.${type}.min`, 'negative');
    if (limit.min > limit.max) add(`priceLimitsCents.${type}.max`, 'order');
  }
  if (policy.payoutMinCents < 100 || policy.payoutMinCents % 100 !== 0) {
    add('payoutMinCents', 'not_whole');
  }
  const packs = policy.topUpPacksCredits;
  if (packs.length < 1 || packs.length > 8 || packs.some((pack) => pack < 1)) {
    add('topUpPacksCredits', 'list');
  } else if (packs.some((pack, i) => i > 0 && pack <= packs[i - 1]!)) {
    add('topUpPacksCredits', 'order');
  }
  if (policy.booking.minNoticeMinutes.min > policy.booking.minNoticeMinutes.max) {
    add('booking.minNoticeMinutes.max', 'order');
  }
  if (policy.call.verifiedShareBp < 1) add('call.verifiedShareBp', 'negative');
  if (policy.call.pingIntervalSec < 5) add('call.pingIntervalSec', 'negative');
  return problems;
}
