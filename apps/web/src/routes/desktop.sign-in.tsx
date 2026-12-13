import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation } from 'convex/react';
import { useEffect, useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { RequireUser } from '~/components/guards';

// The desktop app sends a PKCE challenge (43 base64url characters) and a random state.
const CHALLENGE = /^[A-Za-z0-9_-]{43}$/;
const STATE = /^[A-Za-z0-9_-]{16,64}$/;

export const Route = createFileRoute('/desktop/sign-in')({
  validateSearch: (search: Record<string, unknown>) => ({
    challenge: typeof search['challenge'] === 'string' ? search['challenge'] : '',
    state: typeof search['state'] === 'string' ? search['state'] : '',
  }),
  head: () => ({ meta: [{ name: 'robots', content: 'noindex' }] }),
  component: DesktopSignIn,
});

function DesktopSignIn() {
  const { challenge, state } = Route.useSearch();
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
      <RequireUser>
        {() =>
          CHALLENGE.test(challenge) && STATE.test(state) ? (
            <HandOff challenge={challenge} state={state} />
          ) : (
            <Notice title="desktopSignIn.invalidTitle" body="desktopSignIn.invalidBody" />
          )
        }
      </RequireUser>
    </div>
  );
}

function Notice({ title, body }: { title: string; body: string }) {
  const { t } = useTranslation('common');
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>{t(title)}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <p role="alert" className="text-sm text-muted-foreground">
          {t(body)}
        </p>
      </CardContent>
    </Card>
  );
}

/**
 * Signed in on the web: ask the server for a one-time code tied to the app's challenge and hand it
 * to the desktop app through its videdoo:// link. The code is useless without the app's verifier.
 */
function HandOff({ challenge, state }: { challenge: string; state: string }) {
  const { t } = useTranslation('common');
  const start = useMutation(api.desktopAuth.start);
  const asked = useRef(false);
  const [link, setLink] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    // Once: a code is single use, so a re-render must not ask for a second one.
    if (asked.current) return;
    asked.current = true;
    start({ challenge })
      .then(({ code }) => {
        const url = `videdoo://auth?code=${encodeURIComponent(code)}&state=${encodeURIComponent(state)}`;
        setLink(url);
        window.location.href = url;
      })
      .catch(() => setFailed(true));
  }, [start, challenge, state]);

  if (failed) return <Notice title="desktopSignIn.failedTitle" body="desktopSignIn.failedBody" />;
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>{t('desktopSignIn.title')}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-4">
        {link ? (
          <>
            <p className="text-sm text-muted-foreground">{t('desktopSignIn.done')}</p>
            <a href={link} className={buttonVariants()}>
              {t('desktopSignIn.open')}
            </a>
          </>
        ) : (
          <output className="text-sm text-muted-foreground">{t('desktopSignIn.working')}</output>
        )}
      </CardContent>
    </Card>
  );
}
