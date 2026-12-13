import { api } from '@videdoo/backend/api';
import { healthPingSchema } from '@videdoo/shared';
import { useQuery } from 'convex/react';
import { CheckCircle2Icon, LoaderCircleIcon, XCircleIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { getConvexClient } from '~/lib/convex';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';

function HealthStatus() {
  const { t } = useTranslation('common');
  const result = useQuery(api.health.ping);
  const parsed = result === undefined ? undefined : healthPingSchema.safeParse(result);

  return (
    <output className="flex items-center gap-2 text-sm" data-testid="health-status">
      {parsed === undefined ? (
        <>
          <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
          {t('hello.backendLoading')}
        </>
      ) : parsed.success ? (
        <>
          <CheckCircle2Icon aria-hidden="true" className="size-4 text-brand-emphasis" />
          <span data-testid="health-result">{t('hello.backendOk')}</span>
        </>
      ) : (
        <>
          <XCircleIcon aria-hidden="true" className="size-4 text-destructive" />
          {t('hello.backendError')}
        </>
      )}
    </output>
  );
}

/** The backend check as one line (Settings → About, design spec §8.1 and §8.11). */
export function ServiceStatus() {
  const { t } = useTranslation('common');
  return getConvexClient() ? (
    <HealthStatus />
  ) : (
    <output className="flex items-center gap-2 text-sm" data-testid="health-missing-url">
      <XCircleIcon aria-hidden="true" className="size-4 text-destructive" />
      {t('hello.backendNotConfigured')}
    </output>
  );
}

/** The same check as a card (the teacher home until its own phase). */
export function HealthCard() {
  const { t } = useTranslation('common');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('hello.backend')}</CardTitle>
      </CardHeader>
      <CardContent>
        {getConvexClient() ? (
          <HealthStatus />
        ) : (
          <output className="flex items-center gap-2 text-sm" data-testid="health-missing-url">
            <XCircleIcon aria-hidden="true" className="size-4 text-destructive" />
            {t('hello.backendNotConfigured')}
          </output>
        )}
      </CardContent>
    </Card>
  );
}
