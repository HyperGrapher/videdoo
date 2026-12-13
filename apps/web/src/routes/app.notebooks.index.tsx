import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { RouterLink } from '~/components/router-link';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/app/notebooks/')({ component: Notebooks });

function Notebooks() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const notebooks = useQuery(api.notes.myNotebooks);
  if (notebooks === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('notebooks.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('notebooks.intro')}</p>
      {notebooks.length === 0 ? (
        <p className="text-muted-foreground" data-testid="no-notebooks">
          {t('notebooks.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {notebooks.map((notebook) => (
            <li key={notebook.teacherId}>
              <Card data-testid="notebook-card">
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-medium">{notebook.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {t('notebooks.lessons', { count: notebook.lessons })} ·{' '}
                      {t('notebooks.last', { time: money.dateTime(notebook.lastAt) })}
                    </p>
                  </div>
                  <RouterLink
                    href={`/app/notebooks/${notebook.teacherId}`}
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    {t('notebooks.open')}
                  </RouterLink>
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
