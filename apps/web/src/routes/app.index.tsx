import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { HealthCard } from '~/components/health-card';
import { NotificationsCard } from '~/components/notifications-card';
import { PackagesCard } from '~/components/packages-card';
import { BalanceCard } from '~/components/wallet-card';
import { useCurrentUser } from '~/components/current-user';
import { RouterLink } from '~/components/router-link';

export const Route = createFileRoute('/app/')({ component: StudentHome });

function StudentHome() {
  const { t } = useTranslation('common');
  const state = useCurrentUser();
  const user = state.status === 'ready' ? state.user : null;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">
        {t('app.greeting', { name: user?.displayName ?? '' })}
      </h1>
      {user && user.learning.length === 0 ? (
        <Card>
          <CardHeader>
            <CardTitle>{t('app.welcomeBanner')}</CardTitle>
          </CardHeader>
          <CardContent>
            <RouterLink
              href="/app/welcome"
              className="text-sm text-brand-soft-foreground underline underline-offset-4"
            >
              {t('app.welcomeLink')}
            </RouterLink>
          </CardContent>
        </Card>
      ) : null}
      <BalanceCard />
      <PackagesCard />
      <NotificationsCard />
      <HealthCard />
      {[1, 2].map((n) => (
        <Card key={n}>
          <CardHeader>
            <CardTitle>
              {t('hello.placeholderTitle')} {n}
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm text-muted-foreground">
            {t('hello.placeholderBody')}
          </CardContent>
        </Card>
      ))}
    </>
  );
}
