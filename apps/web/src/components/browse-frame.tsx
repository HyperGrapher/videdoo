import { AppFrame } from './app-frame';
import { useCurrentUser } from './current-user';
import { PublicFrame } from './public-frame';

/**
 * Frame for pages that anyone may open (teacher search and profiles): the app shell for signed-in
 * accounts, the public one for visitors.
 */
export function BrowseFrame({ children }: { children: React.ReactNode }) {
  const state = useCurrentUser();
  if (state.status === 'ready')
    return (
      <AppFrame area="student" contentWidth="wide">
        {() => children}
      </AppFrame>
    );
  return (
    <PublicFrame>
      <div className="mx-auto flex max-w-5xl flex-col gap-4 py-8">{children}</div>
    </PublicFrame>
  );
}
