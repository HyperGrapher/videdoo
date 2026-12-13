import { HeadContent, Outlet, Scripts, createRootRoute } from '@tanstack/react-router';
import { themeInitScript } from '@videdoo/ui/theme';
import { Providers } from '~/components/providers';
import { getRequestLanguage } from '~/lib/request-language';
import appCss from '../styles.css?url';

export const Route = createRootRoute({
  head: () => ({
    meta: [
      { charSet: 'utf-8' },
      { name: 'viewport', content: 'width=device-width, initial-scale=1' },
      { title: 'videdoo' },
    ],
    links: [
      { rel: 'stylesheet', href: appCss },
      { rel: 'icon', type: 'image/svg+xml', href: '/favicon.svg' },
    ],
    // Runs before first paint: sets the `dark` class from localStorage so the page never flashes.
    scripts: [{ children: themeInitScript }],
  }),
  beforeLoad: () => ({ language: getRequestLanguage() }),
  component: RootComponent,
});

function RootComponent() {
  const { language } = Route.useRouteContext();
  return (
    <html lang={language} suppressHydrationWarning>
      <head>
        <HeadContent />
      </head>
      <body>
        <Providers language={language}>
          <Outlet />
        </Providers>
        <Scripts />
      </body>
    </html>
  );
}
