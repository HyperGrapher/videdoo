import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { reportError } from '~/lib/error-tracking';

/** Shown when a route throws while rendering (instead of the router's unstyled default). */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation('common');
  const router = useRouter();
  useEffect(() => {
    console.error('Route error', error);
    reportError(error);
  }, [error]);
  return (
    <main className="mx-auto flex min-h-dvh max-w-[680px] flex-col justify-center gap-3 px-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('routeError.title')}</h1>
      <p className="text-muted-foreground">{t('routeError.body')}</p>
      {import.meta.env.DEV ? (
        <pre className="overflow-x-auto rounded-md border bg-muted p-3 text-xs">
          {error instanceof Error ? error.message : String(error)}
        </pre>
      ) : null}
      <Button
        className="w-fit"
        onClick={() => {
          reset();
          void router.invalidate();
        }}
      >
        {t('routeError.retry')}
      </Button>
    </main>
  );
}
