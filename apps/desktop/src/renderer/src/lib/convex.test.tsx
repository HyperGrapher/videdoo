// @vitest-environment jsdom
import { useConvex, type ConvexReactClient } from 'convex/react';
import { StrictMode, act } from 'react';
import { createRoot } from 'react-dom/client';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./bridge', () => ({
  bridge: {
    auth: {
      status: () => Promise.resolve({ signedIn: false, pending: false }),
      onChange: () => () => undefined,
      getToken: () => Promise.resolve(null),
    },
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe('DesktopConvexProvider', () => {
  it('keeps its client open when StrictMode runs the effects twice', async () => {
    const { DesktopConvexProvider } = await import('./convex');
    const seen: ConvexReactClient[] = [];
    const Probe = () => {
      seen.push(useConvex());
      return null;
    };
    const container = document.createElement('div');
    const root = createRoot(container);
    await act(async () => {
      root.render(
        <StrictMode>
          <DesktopConvexProvider url="https://example.convex.cloud">
            <Probe />
          </DesktopConvexProvider>
        </StrictMode>,
      );
    });
    const client = seen.at(-1);
    // A closed client throws as soon as it is used again.
    expect(client).toBeDefined();
    expect(() => client?.connectionState()).not.toThrow();
    await act(async () => root.unmount());
  });
});
