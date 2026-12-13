import { Link } from '@tanstack/react-router';
import { CallHostProvider, type BackLinkProps } from '@videdoo/call';

const renderBackLink = ({ to, className, children }: BackLinkProps) => (
  <Link to={to} className={className}>
    {children}
  </Link>
);

/** Tells the shared lesson room to show "Back to lessons" as a router link. */
export function WebCallHost({ children }: { children: React.ReactNode }) {
  return <CallHostProvider backLink={renderBackLink}>{children}</CallHostProvider>;
}
