import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { createI18n, type Language } from '@videdoo/i18n';
import { MotionProvider } from '@videdoo/ui/motion';

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/**
 * Renders into a fresh container with i18n and Motion, for the jsdom tests of this package.
 * `rerender` swaps the tree in the same root, so a component sees a prop change.
 */
export async function render(node: React.ReactNode, { language = 'en' as Language } = {}) {
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  const i18n = createI18n(language);
  const wrap = (child: React.ReactNode) => (
    <I18nextProvider i18n={i18n}>
      <MotionProvider>{child}</MotionProvider>
    </I18nextProvider>
  );
  await act(async () => root.render(wrap(node)));
  return {
    container,
    rerender: async (next: React.ReactNode) => {
      await act(async () => root.render(wrap(next)));
    },
    unmount: async () => {
      await act(async () => root.unmount());
      container.remove();
    },
  };
}

export async function click(element: Element | null) {
  if (!element) throw new Error('nothing to click');
  await act(async () => {
    element.dispatchEvent(new MouseEvent('click', { bubbles: true }));
  });
}

export async function press(element: Element | null, key: string) {
  if (!element) throw new Error('nothing to press on');
  await act(async () => {
    element.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
  });
}

/** Lets timers and promises settle (Motion's lazy features, Base UI's transitions). */
export async function settle(ms = 0) {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, ms));
  });
}
