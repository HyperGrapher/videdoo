import { SignIn } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { PublicFrame } from '~/components/public-frame';
import { safeRedirect } from '~/lib/redirect';

export const Route = createFileRoute('/sign-in/$')({
  validateSearch: (search: Record<string, unknown>) => ({
    redirect: typeof search['redirect'] === 'string' ? search['redirect'] : undefined,
  }),
  component: SignInPage,
});

function SignInPage() {
  const { redirect } = Route.useSearch();
  return (
    <PublicFrame>
      <div className="flex justify-center py-10">
        <SignIn
          routing="path"
          path="/sign-in"
          signUpUrl="/sign-up"
          fallbackRedirectUrl={safeRedirect(redirect, '/home')}
        />
      </div>
    </PublicFrame>
  );
}
