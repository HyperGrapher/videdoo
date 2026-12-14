import { PlusIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { formatCredits } from '@videdoo/shared';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { cn } from '@videdoo/ui/lib/utils';
import { MoneyText, PersonRow, TimeInZones } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import { useMoney } from '~/lib/use-money';
import { useViewerZone } from '~/lib/use-viewer-zone';

export interface SummaryData {
  teacher: { name: string; photoUrl: string | null; id: string; timeZone: string };
  kind: 'trial' | 'single' | 'package';
  durationMin: number;
  language: string;
  startsAt: number | undefined;
  /** Credit cents of this lesson; for a package the share taken from it. */
  price: number | undefined;
  instant: boolean;
  balanceCents: number | undefined;
  /** Where "Add credits" comes back to. */
  returnHref: string;
}

/** The credit pack that covers what is missing, for the top-up link. */
function packFor(neededCents: number, packs: number[] | undefined): number | undefined {
  if (!packs || packs.length === 0) return undefined;
  const sorted = [...packs].sort((a, b) => a - b);
  return sorted.find((pack) => pack * 100 >= neededCents) ?? sorted[sorted.length - 1];
}

/**
 * The booking summary (spec §8.4): who, what, when, the total with the wallet check and what the
 * hold means. Without enough credits the box turns warning with "You need N more" and Add credits.
 */
export function BookingSummary({
  data,
  submit,
  className,
}: {
  data: SummaryData;
  submit: React.ReactNode;
  className?: string;
}) {
  const { t, i18n } = useTranslation('common');
  const money = useMoney();
  const zone = useViewerZone();
  const { price, balanceCents, kind } = data;
  const fromPackage = kind === 'package';
  const needed =
    !fromPackage && price !== undefined && balanceCents !== undefined && balanceCents < price
      ? price - balanceCents
      : 0;
  const pack = needed > 0 ? packFor(needed, money.packsCredits) : undefined;
  const topUp = `/app/wallet/top-up?${pack ? `credits=${pack}&` : ''}return=${encodeURIComponent(data.returnHref)}`;

  return (
    <Card
      as="section"
      aria-labelledby="summary-title"
      className={cn('gap-4', className)}
      data-testid="booking-summary"
    >
      <div className="flex flex-col gap-4 px-(--card-spacing)">
        <h2 id="summary-title" className="text-subheading">
          {t('booking.summary.title')}
        </h2>
        <PersonRow
          person={{ id: data.teacher.id, name: data.teacher.name, imageUrl: data.teacher.photoUrl }}
          meta={t(`booking.kinds.${kind === 'package' ? 'packageShort' : kind}`)}
        />
        <dl className="flex flex-col gap-2.5 text-sm">
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t('booking.summary.lesson')}</dt>
            <dd className="text-right font-medium">
              {t('booking.minutes', { count: data.durationMin })}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t('booking.summary.when')}</dt>
            <dd className="text-right font-medium">
              {data.startsAt !== undefined ? (
                <TimeInZones
                  at={data.startsAt}
                  timeZone={zone}
                  other={{ name: data.teacher.name, timeZone: data.teacher.timeZone }}
                />
              ) : (
                <span className="font-normal text-muted-foreground">
                  {t('booking.summary.noTime')}
                </span>
              )}
            </dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="text-muted-foreground">{t('booking.summary.mode')}</dt>
            <dd className="text-right font-medium">
              {data.instant ? t('booking.summary.instant') : t('booking.summary.request')}
            </dd>
          </div>
        </dl>
      </div>

      <div
        className={cn(
          'mx-(--card-spacing) flex flex-col gap-1.5 rounded-xl p-3',
          needed > 0 ? 'bg-warning-soft text-warning-soft-foreground' : 'bg-muted',
        )}
      >
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-sm font-medium">{t('booking.summary.total')}</span>
          <span className="text-heading" data-testid="booking-price">
            {price === undefined ? (
              '–'
            ) : fromPackage ? (
              <span className="flex flex-col items-end">
                {t('booking.summary.fromPackage')}
                <span className="text-caption font-normal text-muted-foreground">
                  <MoneyText cents={price} />
                </span>
              </span>
            ) : (
              <MoneyText cents={price} animate />
            )}
          </span>
        </div>
        {price !== undefined && !fromPackage && money.signedIn ? (
          <p className="text-right text-caption opacity-80">
            {t('patterns.approx', { amount: money.inCurrency(price) })}
          </p>
        ) : null}
        {!fromPackage && price !== undefined && balanceCents !== undefined && needed === 0 ? (
          <p className="text-caption text-muted-foreground" data-testid="wallet-after">
            {t('booking.summary.walletAfter', {
              after: formatCredits(balanceCents - price, i18n.language),
              before: formatCredits(balanceCents, i18n.language),
            })}
          </p>
        ) : null}
        {needed > 0 ? (
          <div className="flex flex-col gap-2" role="alert" data-testid="booking-insufficient">
            <p className="text-sm font-medium">
              {t('booking.errors.INSUFFICIENT_FUNDS')}{' '}
              {t('booking.summary.needMore', { amount: money.credits(needed) })}
            </p>
            <RouterLink
              href={topUp}
              className={cn(buttonVariants({ variant: 'brand' }), 'self-start')}
            >
              <PlusIcon aria-hidden="true" />
              {t('wallet.addCredits')}
            </RouterLink>
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2 px-(--card-spacing)">
        {submit}
        <p className="text-caption text-muted-foreground">
          {data.instant ? t('booking.summary.holdInstant') : t('booking.requestHint')}
        </p>
        <p className="text-caption text-muted-foreground">{t('booking.summary.policy')}</p>
      </div>
    </Card>
  );
}

export function SubmitButton({ label, disabled }: { label: string; disabled: boolean }) {
  return (
    <Button
      type="submit"
      form="booking-form"
      variant="brand"
      size="lg"
      className="w-full"
      disabled={disabled}
      data-testid="booking-submit"
    >
      {label}
    </Button>
  );
}
