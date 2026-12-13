import { Link, useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { ErrorState } from '@videdoo/ui/patterns';
import { reportError } from '~/lib/error-tracking';

/**
 * Shown when a route throws while rendering (spec §11): the page-size error state with Reload and
 * Go home. The error still goes to error tracking.
 */
export function RouteError({ error, reset }: ErrorComponentProps) {
  const { t } = useTranslation('common');
  const router = useRouter();
  useEffect(() => {
    console.error('Route error', error);
    reportError(error);
  }, [error]);
  return (
    <main className="flex min-h-dvh flex-col items-center justify-center gap-4 bg-background px-4">
      <ErrorState
        size="page"
        title={t('routeError.title')}
        body={t('routeError.body')}
        retryLabel={t('patterns.reload')}
        onRetry={() => {
          reset();
          void router.invalidate();
        }}
        action={
          <Link to="/" className={buttonVariants({ variant: 'outline' })}>
            {t('patterns.goHome')}
          </Link>
        }
      />
      {import.meta.env.DEV ? (
        <pre className="max-w-xl overflow-x-auto rounded-md border bg-muted p-3 text-xs">
          {error instanceof Error ? error.message : String(error)}
        </pre>
      ) : null}
    </main>
  );
}
