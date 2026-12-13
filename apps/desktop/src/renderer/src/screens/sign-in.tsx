import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Logo } from '@videdoo/ui/app-shell';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { bridge } from '../lib/bridge';

/** Signed out: one button that continues in the system browser. */
export function SignInScreen({ pending }: { pending: boolean }) {
  const { t } = useTranslation('common');
  const [error, setError] = useState<'failed' | 'timeout' | null>(null);

  const signIn = async () => {
    setError(null);
    try {
      await bridge.auth.signIn();
    } catch (cause) {
      // The service rejects with 'timeout' when the browser step took too long, and with
      // 'replaced' when a newer sign-in started (nothing to show then).
      const message = cause instanceof Error ? cause.message : '';
      if (message.includes('replaced')) return;
      setError(message.includes('timeout') ? 'timeout' : 'failed');
    }
  };

  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 text-foreground">
      <Logo />
      <Card className="w-full max-w-md">
        <CardHeader>
          <CardTitle>
            <h1 className="text-xl font-semibold">{t('desktop.signIn.title')}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col items-start gap-4">
          <p className="text-sm text-muted-foreground">{t('desktop.signIn.body')}</p>
          {pending ? (
            <div className="flex flex-col gap-2">
              <output className="text-sm font-medium">{t('desktop.signIn.waiting')}</output>
              <p className="text-sm text-muted-foreground">{t('desktop.signIn.waitingHint')}</p>
              <Button variant="outline" onClick={() => void signIn()}>
                {t('desktop.signIn.button')}
              </Button>
            </div>
          ) : (
            <Button onClick={() => void signIn()}>{t('desktop.signIn.button')}</Button>
          )}
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {t(error === 'timeout' ? 'desktop.signIn.timeout' : 'desktop.signIn.failed')}
            </p>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}

/** The account is not a teacher's. The server would refuse the lessons anyway. */
export function TeachersOnlyScreen() {
  const { t } = useTranslation('common');
  return (
    <div className="flex min-h-dvh flex-col items-center justify-center gap-6 bg-background px-4 text-foreground">
      <Logo />
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-start gap-4">
          <p role="alert" className="text-sm">
            {t('desktop.signIn.teachersOnly')}
          </p>
          <Button variant="outline" onClick={() => void bridge.auth.signOut()}>
            {t('desktop.home.signOut')}
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
