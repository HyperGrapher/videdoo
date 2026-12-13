import { Component, type ErrorInfo, type ReactNode } from 'react';
import { useTranslation } from 'react-i18next';
import { Card } from '@videdoo/ui/components/ui/card';
import { ErrorState } from '@videdoo/ui/patterns';
import { reportError } from '~/lib/error-tracking';

function CardError({ title, onRetry }: { title?: string; onRetry: () => void }) {
  const { t } = useTranslation('common');
  return (
    <Card data-testid="card-error">
      <ErrorState
        title={title ?? t('states.cardErrorTitle')}
        body={t('states.cardErrorBody')}
        onRetry={onRetry}
      />
    </Card>
  );
}

/**
 * One card's error boundary (design spec §11): a query that fails shows an error state with
 * Retry in place of that card, and the rest of the page keeps working. The error is reported.
 */
export class CardBoundary extends Component<
  { children: ReactNode; title?: string },
  { failed: boolean; attempt: number }
> {
  override state = { failed: false, attempt: 0 };

  static getDerivedStateFromError() {
    return { failed: true };
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Card error', error, info.componentStack);
    reportError(error);
  }

  override render() {
    if (this.state.failed) {
      return (
        <CardError
          title={this.props.title}
          onRetry={() => this.setState((s) => ({ failed: false, attempt: s.attempt + 1 }))}
        />
      );
    }
    return <div key={this.state.attempt} className="contents">{this.props.children}</div>;
  }
}
