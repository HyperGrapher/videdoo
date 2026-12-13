import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { reportError } from './error-tracking';

function CrashScreen() {
  const { t } = useTranslation('common');
  return (
    <main className="flex min-h-dvh items-center justify-center bg-background p-6 text-foreground">
      <div role="alert" className="flex max-w-md flex-col gap-3">
        <h1 className="text-xl font-semibold">{t('desktop.crash.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('desktop.crash.body')}</p>
        <Button className="self-start" onClick={() => window.location.reload()}>
          {t('desktop.crash.reload')}
        </Button>
      </div>
    </main>
  );
}

/** A render error shows this screen instead of leaving the window empty. */
export class CrashBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Renderer crashed', error, info.componentStack);
    reportError(error);
  }

  override render() {
    return this.state.failed ? <CrashScreen /> : this.props.children;
  }
}
