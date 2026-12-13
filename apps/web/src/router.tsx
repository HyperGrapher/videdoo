import { createRouter } from '@tanstack/react-router';
import type { PageLayoutName } from '@videdoo/ui/app-shell';
import { NotFound } from './components/not-found';
import { RouteError } from './components/route-error';
import { initErrorTracking } from './lib/error-tracking';
import { routeTree } from './routeTree.gen';

export function getRouter() {
  initErrorTracking();
  return createRouter({
    routeTree,
    scrollRestoration: true,
    defaultPreload: 'intent',
    defaultNotFoundComponent: NotFound,
    defaultErrorComponent: RouteError,
  });
}

declare module '@tanstack/react-router' {
  interface Register {
    router: ReturnType<typeof getRouter>;
  }
  interface StaticDataRouteOption {
    /** The page layout inside the app shell (design spec §3.3); `feed` when not set. */
    layout?: PageLayoutName;
  }
}
