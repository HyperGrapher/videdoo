import { api } from '@videdoo/backend/api';
import { useConvexAuth, useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { bridge } from './lib/bridge';
import { DesktopConvexProvider } from './lib/convex';
import { useShell } from './lib/shell-store';
import { useAuthStatus } from './lib/use-auth-status';
import { HomeScreen } from './screens/home';
import { ScreenPicker } from './screens/screen-picker';
import { ApplicantScreen } from './screens/applicant';
import { SignInScreen } from './screens/sign-in';
import { StudioScreen } from './screens/studio';

const CONVEX_URL = import.meta.env.VITE_CONVEX_URL ?? '';

export function App() {
  const { t } = useTranslation('common');
  if (!CONVEX_URL) {
    return (
      <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
        <p role="alert" className="max-w-md text-sm">
          {t('desktop.signIn.noConfig')}
        </p>
      </main>
    );
  }
  return (
    <DesktopConvexProvider url={CONVEX_URL}>
      <Screens />
      <ScreenPicker />
    </DesktopConvexProvider>
  );
}

function Loading() {
  const { t } = useTranslation('common');
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background text-foreground">
      <output className="text-sm text-muted-foreground">{t('desktop.loading')}</output>
    </main>
  );
}

function Screens() {
  const status = useAuthStatus();
  if (!status.known) return <Loading />;
  if (!status.signedIn) return <SignInScreen pending={status.pending} />;
  return <SignedIn />;
}

function SignedIn() {
  const { isAuthenticated, isLoading } = useConvexAuth();
  const user = useQuery(api.users.me, isAuthenticated ? {} : 'skip');
  const lessonId = useShell((state) => state.lessonId);

  if (isLoading || !isAuthenticated || user === undefined) return <Loading />;
  if (user === null) return <ApplicantScreen />;
  // Not a teacher yet: an applicant can run the tech check, anyone else is pointed to the website.
  if (!user.roles.includes('teacher')) return <ApplicantScreen />;
  if (lessonId) return <StudioScreen lessonId={lessonId} />;
  return <HomeScreen timeZone={user.timeZone} />;
}

// Kept for tests that mount the screens with their own bridge.
export { bridge };
