import { createContext, useContext, useMemo, type ReactNode } from 'react';

export interface BackLinkProps {
  /** Where a link goes when the host has pages: `/teach/lessons` or `/app/lessons`. */
  to: string;
  className?: string;
  children: ReactNode;
}

export type RenderBackLink = (props: BackLinkProps) => ReactNode;

const plainBackLink: RenderBackLink = ({ to, className, children }) => (
  <a href={to} className={className}>
    {children}
  </a>
);

/** Lets the host choose what to share before the browser's `getDisplayMedia` runs. */
export type PickScreen = () => Promise<boolean>;

interface Host {
  backLink: RenderBackLink;
  /** Absent on the web, where the browser shows its own picker. */
  pickScreen?: PickScreen;
}

const HostContext = createContext<Host>({ backLink: plainBackLink });

/**
 * The room is shared by the web app (which has pages and a router) and the desktop app (which has
 * none). The host says how "Back to lessons" is shown: a router link on the web, a button in the
 * desktop app. The desktop app also opens its own screen and window picker before sharing
 * (`pickScreen`; false means the teacher cancelled). Without a provider the room uses a plain
 * link and the browser's picker.
 */
export function CallHostProvider({
  backLink,
  pickScreen,
  children,
}: {
  backLink: RenderBackLink;
  pickScreen?: PickScreen;
  children: ReactNode;
}) {
  const value = useMemo(() => ({ backLink, pickScreen }), [backLink, pickScreen]);
  return <HostContext.Provider value={value}>{children}</HostContext.Provider>;
}

export function useBackLink(): RenderBackLink {
  return useContext(HostContext).backLink;
}

export function usePickScreen(): PickScreen | undefined {
  return useContext(HostContext).pickScreen;
}
