import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { createI18n } from '@videdoo/i18n';
import { MotionProvider } from '@videdoo/ui/motion';
import { App } from './App';
import { CrashBoundary } from './lib/error-boundary';
import { initErrorTracking } from './lib/error-tracking';
import { systemLanguage } from './lib/language';
import './styles.css';

initErrorTracking();

// Dark only, no toggle (decision U1). The class is also in index.html for the first paint.
document.documentElement.classList.add('dark');

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

createRoot(root).render(
  <StrictMode>
    <I18nextProvider i18n={createI18n(systemLanguage())}>
      <MotionProvider>
        <CrashBoundary>
          <App />
        </CrashBoundary>
      </MotionProvider>
    </I18nextProvider>
  </StrictMode>,
);
