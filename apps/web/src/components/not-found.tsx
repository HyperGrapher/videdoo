import { Link } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';

export function NotFound() {
  const { t } = useTranslation('common');
  return (
    <main className="mx-auto flex min-h-dvh max-w-[680px] flex-col justify-center gap-3 px-4">
      <h1 className="text-2xl font-semibold tracking-tight">{t('notFound.title')}</h1>
      <p className="text-muted-foreground">{t('notFound.body')}</p>
      <Link to="/" className="w-fit text-brand-soft-foreground underline underline-offset-4">
        {t('nav.home')}
      </Link>
    </main>
  );
}
