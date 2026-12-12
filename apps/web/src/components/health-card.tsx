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
    <output className="flex items-center gap-2 text-sm" data-testid="health-status">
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
    </output>
  );
}

/**
 * Calls `health.ping` on Convex. The client is created in the browser only, so the server
 * render shows the loading line. In M1 the provider moves to the root route with auth.
 */
function ConvexHealth() {
  const { t } = useTranslation('common');
  const url = import.meta.env.VITE_CONVEX_URL;
  const [client] = useState(() => (url ? new ConvexReactClient(url) : null));
  if (!client) {
    return (
      <output className="flex items-center gap-2 text-sm" data-testid="health-missing-url">
        <XCircleIcon aria-hidden="true" className="size-4 text-destructive" />
        {t('hello.backendNotConfigured')}
      </output>
    );
  }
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
            <output className="flex items-center gap-2 text-sm">
              <LoaderCircleIcon aria-hidden="true" className="size-4 animate-spin" />
              {t('hello.backendLoading')}
            </output>
          }
        >
          <ConvexHealth />
        </ClientOnly>
      </CardContent>
    </Card>
  );
}
