import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { errorCode } from '~/lib/errors';
import { useMoney } from '~/lib/use-money';

/** The student's lesson packages with what is left and when they end (plan/04 "Packages"). */
export function PackagesCard() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const packages = useQuery(api.packages.listMine);
  const extend = useMutation(api.packages.extend);
  const [error, setError] = useState<string | null>(null);

  const visible = (packages ?? []).filter((pkg) => pkg.status === 'active');
  if (packages === undefined || visible.length === 0) return null;

  return (
    <Card data-testid="packages-card">
      <CardHeader>
        <CardTitle>
          <h2>{t('booking.packages.mine')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <ul className="flex flex-col gap-3">
          {visible.map((pkg) => (
            <li key={pkg._id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span>
                {t('booking.packages.mineLine', {
                  name: pkg.teacherName,
                  left: pkg.lessonsLeft,
                  size: pkg.size,
                  minutes: pkg.durationMin,
                  date: money.dateTime(pkg.expiry),
                })}
              </span>
              {pkg.canExtend ? (
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void extend({ packageId: pkg._id as Id<'packages'> }).catch((e: unknown) =>
                      setError(errorCode(e) ?? 'UNKNOWN'),
                    )
                  }
                >
                  {t('booking.packages.extend')}
                </Button>
              ) : null}
            </li>
          ))}
        </ul>
        {error ? (
          <p className="text-sm text-destructive" role="alert">
            {t(`lessons.errors.${error}`, { defaultValue: t('lessons.errors.UNKNOWN') })}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}
