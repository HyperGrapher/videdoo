import { ClientOnly } from '@tanstack/react-router';
import { api } from '@videdoo/backend/api';
import { healthPingSchema } from '@videdoo/shared';
import { ConvexProvider, ConvexReactClient, useQuery } from 'convex/react';
import { CheckCircle2Icon, LoaderCircleIcon, XCircleIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';

function HealthStatus() {
  const { t } = useTranslation('common');
  const result = useQuery(api.health.ping);
  const parsed = result === undefined ? undefined : healthPingSchema.safeParse(result);

  return (
    <p className="flex items-center gap-2 text-sm" role="status" data-testid="health-status">
      {parsed === undefined ? (
        <>
          <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
          {t('hello.backendLoading')}
        </>
      ) : parsed.success ? (
        <>
          <CheckCircle2Icon aria-hidden="true" className="size-4 text-brand" />
          <span data-testid="health-result">{t('hello.backendOk')}</span>
        </>
      ) : (
        <>
          <XCircleIcon aria-hidden="true" className="size-4 text-destructive" />
          {t('hello.backendError')}
        </>
      )}
    </p>
  );
}

/**
 * Calls `health.ping` on Convex. The client is created in the browser only, so the server
 * render shows the loading line. In M1 the provider moves to the root route with auth.
 */
function ConvexHealth() {
  const [client] = useState(() => new ConvexReactClient(import.meta.env.VITE_CONVEX_URL));
  return (
    <ConvexProvider client={client}>
      <HealthStatus />
    </ConvexProvider>
  );
}

export function HealthCard() {
  const { t } = useTranslation('common');
  return (
    <Card>
      <CardHeader>
        <CardTitle>{t('hello.backend')}</CardTitle>
      </CardHeader>
      <CardContent>
        <ClientOnly
          fallback={
            <p className="flex items-center gap-2 text-sm" role="status">
              <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
              {t('hello.backendLoading')}
            </p>
          }
        >
          <ConvexHealth />
        </ClientOnly>
      </CardContent>
    </Card>
  );
}
