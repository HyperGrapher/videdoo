import { createContext, useContext, type ReactNode } from 'react';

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

const BackLinkContext = createContext<RenderBackLink>(plainBackLink);

/**
 * The room is shared by the web app (which has pages and a router) and the desktop app (which has
 * none). The host says how "Back to lessons" is shown: a router link on the web, a button in the
 * desktop app. Without a provider it is a plain link.
 */
export function CallHostProvider({
  backLink,
  children,
}: {
  backLink: RenderBackLink;
  children: ReactNode;
}) {
  return <BackLinkContext.Provider value={backLink}>{children}</BackLinkContext.Provider>;
}

export function useBackLink(): RenderBackLink {
  return useContext(BackLinkContext);
}
