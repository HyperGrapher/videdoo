import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, type useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  LESSON_DURATIONS,
  PACKAGE_SIZES,
  lessonPriceFor,
  packageDiscountKey,
  packagePrice,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

type Teacher = NonNullable<ReturnType<typeof useQuery<typeof api.teachers.get>>>;

/** Buying a package of lessons with this teacher (plan/03 "Packages"), a section of the booking page. */
export function PackagePurchase({ teacher }: { teacher: Teacher }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const buy = useMutation(api.packages.buy);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [message, setMessage] = useState<{ kind: 'ok' | 'error'; text: string } | null>(null);

  const rows = PACKAGE_SIZES.flatMap((size) => {
    const discount = teacher.packageDiscounts[packageDiscountKey(size)];
    if (!discount) return [];
    return LESSON_DURATIONS.flatMap((durationMin) => {
      const unit = lessonPriceFor(teacher.prices, 'single', durationMin);
      if (unit === undefined) return [];
      return [
        { size, durationMin, discount, priceCents: packagePrice(unit, size, discount).priceCents },
      ];
    });
  });
  if (rows.length === 0) return null;

  const purchase = async (size: number, durationMin: number) => {
    setMessage(null);
    try {
      await buy({ teacherId: teacher.userId as Id<'users'>, durationMin, size });
      setConfirming(null);
      setMessage({ kind: 'ok', text: t('booking.packages.bought') });
    } catch (error) {
      setConfirming(null);
      const code = errorCode(error) ?? 'UNKNOWN';
      setMessage({
        kind: 'error',
        text: t(`booking.errors.${code}`, { defaultValue: t('booking.errors.UNKNOWN') }),
      });
    }
  };

  return (
    <Card as="section" id="packages" data-testid="package-purchase" className="scroll-mt-24">
      <CardHeader>
        <CardTitle>
          <h2>{t('booking.packages.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('booking.packages.body')}</p>
        <ul className="flex flex-col gap-3">
          {rows.map((row) => {
            const id = `${row.size}-${row.durationMin}`;
            return (
              <li key={id} className="flex flex-col gap-2 rounded-lg border p-3">
                <p className="text-sm">
                  {t('booking.packages.line', {
                    count: row.size,
                    minutes: row.durationMin,
                    discount: row.discount,
                    price: money.credits(row.priceCents),
                  })}
                </p>
                {confirming === id ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <Button size="sm" onClick={() => void purchase(row.size, row.durationMin)}>
                      {t('booking.packages.confirm', { price: money.credits(row.priceCents) })}
                    </Button>
                    <Button size="sm" variant="outline" onClick={() => setConfirming(null)}>
                      {t('booking.packages.cancel')}
                    </Button>
                  </div>
                ) : (
                  <Button
                    size="sm"
                    variant="outline"
                    className="self-start"
                    onClick={() => setConfirming(id)}
                  >
                    {t('booking.packages.buy')}
                  </Button>
                )}
              </li>
            );
          })}
        </ul>
        {message ? (
          message.kind === 'error' ? (
            <p className="text-sm text-destructive" role="alert" data-testid="package-message">
              {message.text}
            </p>
          ) : (
            <output className="block text-sm" data-testid="package-message">
              {message.text}
            </output>
          )
        ) : null}
      </CardContent>
    </Card>
  );
}
