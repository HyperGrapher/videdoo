import { useRouter } from '@tanstack/react-router';
import type { ShellLink } from '@videdoo/ui/app-shell';

/**
 * Nav link for the shell: a real <a href> (so open-in-new-tab and middle click work)
 * that navigates inside the app on a normal click.
 */
export const RouterLink: ShellLink = ({ href, onClick, children, ...props }) => {
  const router = useRouter();
  return (
    <a
      href={href}
      {...props}
      onClick={(event) => {
        onClick?.(event);
        const plain =
          event.button === 0 &&
          !event.metaKey &&
          !event.ctrlKey &&
          !event.shiftKey &&
          !event.altKey;
        if (event.defaultPrevented || !plain || !href.startsWith('/')) return;
        event.preventDefault();
        void router.navigate({ href });
      }}
    >
      {children}
    </a>
  );
};
