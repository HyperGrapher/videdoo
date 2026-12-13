import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { RequireUser } from '~/components/guards';
import { homePathFor, readLastMode } from '~/lib/mode';

/**
 * /home (design spec §7.3): teachers who last used teaching mode on this device go to /teach,
 * everyone else to /app. Sign-in's fallback, "Open app" and the public logo point here.
 */
export const Route = createFileRoute('/home')({ component: Home });

function Redirect({ roles }: { roles: Parameters<typeof homePathFor>[0] }) {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  useEffect(() => {
    void navigate({ href: homePathFor(roles, readLastMode()), replace: true });
  }, [navigate, roles]);
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <output className="text-muted-foreground">{t('auth.loading')}</output>
    </div>
  );
}

function Home() {
  return <RequireUser>{(user) => <Redirect roles={user.roles} />}</RequireUser>;
}
