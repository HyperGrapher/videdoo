import { useNavigate, useRouterState } from '@tanstack/react-router';
import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { Link } from '@tanstack/react-router';
import type { Role } from '@videdoo/shared';
import { GraduationCapIcon, ShieldIcon } from 'lucide-react';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { useCurrentUser } from './current-user';

function Centered({ children }: { children: React.ReactNode }) {
  return (
    <div className="mx-auto flex min-h-dvh max-w-md flex-col justify-center gap-4 px-4">
      {children}
    </div>
  );
}

function AdultConfirmation({ onConfirm }: { onConfirm: () => Promise<void> }) {
  const { t } = useTranslation('common');
  return (
    <Centered>
      <Card>
        <CardHeader>
          <CardTitle>
            <h1>{t('auth.adultConfirmTitle')}</h1>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <form
            className="flex flex-col gap-4"
            onSubmit={(event) => {
              event.preventDefault();
              void onConfirm();
            }}
          >
            <p className="text-sm text-muted-foreground">{t('auth.adultConfirmBody')}</p>
            <Field orientation="horizontal">
              <Checkbox id="adult" name="adult" required />
              <FieldLabel htmlFor="adult">{t('auth.adultLabel')}</FieldLabel>
            </Field>
            <Button type="submit">{t('auth.adultConfirmButton')}</Button>
          </form>
        </CardContent>
      </Card>
    </Centered>
  );
}

/**
 * Children render only for a signed-in user with an account. Signed-out visitors are sent to
 * sign-in and come back afterwards. Data is protected on the server regardless (convex/lib/auth.ts).
 */
export function RequireUser({ children }: { children: (user: ReadyUser) => React.ReactNode }) {
  const { t } = useTranslation('common');
  const state = useCurrentUser();
  const navigate = useNavigate();
  // The way back keeps the query string (the desktop sign-in page needs its parameters).
  const here = useRouterState({ select: (s) => s.location.pathname + s.location.searchStr });
  const redirected = useRef(false);

  useEffect(() => {
    // Once: after the first redirect the pathname is /sign-in, and that must not become the way back.
    if (state.status === 'signed-out' && !redirected.current) {
      redirected.current = true;
      void navigate({ href: `/sign-in?redirect=${encodeURIComponent(here)}` });
    }
  }, [state.status, navigate, here]);

  if (state.status === 'ready') return <>{children(state.user)}</>;
  if (state.status === 'needs-adult-confirmation') {
    return <AdultConfirmation onConfirm={state.confirmAdult} />;
  }
  if (state.status === 'error') {
    return (
      <Centered>
        <p role="alert">{t('auth.error')}</p>
        <Button onClick={() => window.location.reload()}>{t('auth.reload')}</Button>
      </Centered>
    );
  }
  return (
    <Centered>
      <output className="text-muted-foreground">
        {state.status === 'signed-out' ? t('auth.redirecting') : t('auth.loading')}
      </output>
    </Centered>
  );
}

type ReadyUser = Extract<ReturnType<typeof useCurrentUser>, { status: 'ready' }>['user'];

/**
 * Shown inside the shell when the account lacks a role, as an empty state: teacher pages offer
 * "Become a teacher", admin pages the way back. The server enforces the same rule.
 */
export function RoleGate({
  user,
  area,
  children,
}: {
  user: ReadyUser;
  area: Role;
  children: React.ReactNode;
}) {
  const { t } = useTranslation('common');
  if (user.roles.includes(area)) return <>{children}</>;
  const Icon = area === 'admin' ? ShieldIcon : GraduationCapIcon;
  return (
    <Card data-testid="no-access" className="items-center px-6 py-10 text-center">
      <span className="flex size-14 items-center justify-center rounded-full bg-brand-soft text-brand-emphasis">
        <Icon aria-hidden="true" className="size-7" strokeWidth={1.75} />
      </span>
      <div className="flex max-w-sm flex-col gap-1.5">
        <h1 className="text-heading">{t('noAccess.title')}</h1>
        <p className="text-sm text-muted-foreground">
          {area === 'admin' ? t('noAccess.admin') : t('noAccess.teacher')}
        </p>
      </div>
      <div className="flex flex-wrap justify-center gap-2">
        {area === 'teacher' ? (
          <Link to="/become-a-teacher" className={buttonVariants({ variant: 'brand' })}>
            {t('mode.becomeTeacher')}
          </Link>
        ) : null}
        <Link
          to="/app"
          className={buttonVariants({ variant: area === 'teacher' ? 'ghost' : 'outline' })}
        >
          {t('noAccess.back')}
        </Link>
      </div>
    </Card>
  );
}
