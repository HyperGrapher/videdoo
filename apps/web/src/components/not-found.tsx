import { Link } from '@tanstack/react-router';
import { CompassIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { EmptyState } from '@videdoo/ui/patterns';

/** Any unknown URL (spec §11): the page-size empty state with a way home. */
export function NotFound() {
  const { t } = useTranslation('common');
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background px-4">
      <EmptyState
        size="page"
        icon={CompassIcon}
        title={t('notFound.title')}
        body={t('notFound.body')}
        action={
          <Link to="/" className={buttonVariants({ variant: 'brand' })}>
            {t('patterns.goHome')}
          </Link>
        }
      />
    </main>
  );
}
