import { useSyncExternalStore } from 'react';
import { browseModeFor, readLastMode, type RememberedMode } from '~/lib/mode';
import { AppFrame } from './app-frame';
import { useCurrentUser } from './current-user';
import { PublicFrame } from './public-frame';

const subscribe = (onChange: () => void) => {
  window.addEventListener('storage', onChange);
  return () => window.removeEventListener('storage', onChange);
};

/** The last mode on this device; null on the server and before hydration. */
function useLastMode(): RememberedMode | null {
  return useSyncExternalStore(subscribe, readLastMode, () => null);
}

/**
 * Frame for pages that anyone may open (teacher search and profiles): for signed-in accounts the
 * shell of the last mode (design spec §7.1, so "My public profile" stays in teaching mode), the
 * public one for visitors. These pages don't change the remembered mode.
 */
export function BrowseFrame({
  children,
  wide = false,
}: {
  children: React.ReactNode;
  /** Dashboard, filter and other 1200 px pages; the default is the 1024 px column for visitors. */
  wide?: boolean;
}) {
  const state = useCurrentUser();
  const lastMode = useLastMode();
  if (state.status === 'ready')
    return (
      <AppFrame
        area={browseModeFor(state.user.roles, lastMode)}
        contentWidth="wide"
        rememberMode={false}
      >
        {() => children}
      </AppFrame>
    );
  return (
    <PublicFrame>
      <div
        className={`mx-auto flex w-full flex-col gap-4 py-8 ${wide ? 'max-w-[1200px]' : 'max-w-5xl'}`}
      >
        {children}
      </div>
    </PublicFrame>
  );
}
