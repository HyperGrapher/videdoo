import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { createMockBridge } from '@videdoo/media';
import type { AppVersion } from '@videdoo/shared/desktop-bridge';
import { Logo } from '@videdoo/ui/app-shell';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';

// The renderer never touches Node: it talks to the main process only through window.desktopBridge.
// In a plain browser tab (development, tests) a mock stands in.
const bridge = window.desktopBridge ?? createMockBridge();

export function App() {
  const { t } = useTranslation('common');
  const [info, setInfo] = useState<AppVersion | null>(null);

  useEffect(() => {
    let cancelled = false;
    void bridge.version().then((value) => {
      if (!cancelled) setInfo(value);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center border-b bg-card px-4">
        <Logo />
      </header>
      <main className="mx-auto flex max-w-[680px] flex-col gap-4 px-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('desktop.title')}</h1>
        <Card>
          <CardHeader>
            <CardTitle>{t('desktop.about')}</CardTitle>
          </CardHeader>
          <CardContent className="text-sm" data-testid="app-info">
            {info ? (
              <p>
                {t('desktop.version')}: <span data-testid="app-version">{info.version}</span> (
                {info.platform})
              </p>
            ) : (
              <p className="text-muted-foreground">{t('desktop.loading')}</p>
            )}
          </CardContent>
        </Card>
      </main>
    </div>
  );
}
