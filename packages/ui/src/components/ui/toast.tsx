import { Toast } from '@base-ui/react/toast';
import { XIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cn } from '@videdoo/ui/lib/utils';
import { buttonVariants } from './button';

/**
 * One toast manager for the app (spec §11): call `toast()` from anywhere, render `<Toaster />` once.
 * Toasts sit bottom-right on desktop and bottom-centre above the tab bar on phones, last 4 s,
 * pause on hover and focus, show at most 3, and are announced politely (Base UI's viewport is a
 * live region).
 */
export const toastManager = Toast.createToastManager();

export interface ToastOptions {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** A button in the toast, e.g. Undo or Switch to teaching. */
  action?: { label: string; onClick: () => void };
  /** `high` interrupts a screen reader (errors); the default is polite. */
  priority?: 'low' | 'high';
  timeout?: number;
  /** Adding a toast with the same id replaces it instead of stacking a second one. */
  id?: string;
}

export function toast({ title, description, action, priority, timeout, id }: ToastOptions): string {
  return toastManager.add({
    id,
    title,
    description,
    priority,
    timeout,
    actionProps: action ? { children: action.label, onClick: action.onClick } : undefined,
  });
}

function ToastList() {
  const { t } = useTranslation('common');
  const { toasts } = Toast.useToastManager();
  return toasts.map((item) => (
    <Toast.Root
      key={item.id}
      toast={item}
      data-testid="toast"
      className={cn(
        'pointer-events-auto flex w-full items-start gap-3 rounded-xl bg-popover p-3 pl-4 text-popover-foreground shadow-lg ring-1 ring-foreground/10',
        'transition-[opacity,transform] duration-base ease-out-soft data-starting-style:translate-y-2 data-starting-style:opacity-0 data-ending-style:opacity-0 data-ending-style:duration-fast data-limited:hidden',
      )}
    >
      <div className="flex min-w-0 flex-1 flex-col gap-0.5 py-1">
        <Toast.Title className="text-sm font-medium" />
        <Toast.Description className="text-small text-muted-foreground" />
      </div>
      {item.actionProps ? (
        <Toast.Action className={buttonVariants({ variant: 'soft', size: 'sm' })} />
      ) : null}
      <Toast.Close
        aria-label={t('toast.close')}
        className={buttonVariants({ variant: 'ghost', size: 'icon-sm' })}
      >
        <XIcon aria-hidden="true" />
      </Toast.Close>
    </Toast.Root>
  ));
}

/** Renders the toasts. Put it once near the root of an app. */
export function Toaster() {
  return (
    <Toast.Provider toastManager={toastManager} limit={3} timeout={4000}>
      <Toast.Portal>
        <Toast.Viewport
          data-testid="toaster"
          className="pointer-events-none fixed inset-x-3 bottom-[calc(5rem+env(safe-area-inset-bottom))] z-[70] mx-auto flex max-w-sm flex-col gap-2 outline-none md:inset-x-auto md:right-6 md:bottom-6 md:mx-0 md:w-96 md:max-w-none"
        >
          <ToastList />
        </Toast.Viewport>
      </Toast.Portal>
    </Toast.Provider>
  );
}
