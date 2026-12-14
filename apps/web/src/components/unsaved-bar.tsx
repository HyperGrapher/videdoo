import { useBlocker } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { ConfirmDialog } from '@videdoo/ui/patterns';
import { AnimatePresence, m, snappy, useReducedMotion } from '@videdoo/ui/motion';

/**
 * The save bar of a page whose form is its whole content (Calendar, Pricing; spec §9.4 and §9.5):
 * it slides up when the form differs from what is saved, above the phone tab bar, and says what it
 * will do. It belongs inside the `form`: Save submits it. While the form is dirty it also guards
 * leaving the page: moving to another page asks first, and closing the tab uses the browser's own
 * warning.
 */
export function UnsavedBar({
  dirty,
  saving,
  failed,
  onDiscard,
  saveLabel,
  saveTestId,
  error,
}: {
  dirty: boolean;
  saving: boolean;
  failed?: boolean;
  onDiscard: () => void;
  saveLabel: string;
  saveTestId?: string;
  /** A problem with the form's content, shown in place of "Unsaved changes". */
  error?: string;
}) {
  const { t } = useTranslation('common');
  const reduced = useReducedMotion();
  const blocker = useBlocker({
    shouldBlockFn: ({ current, next }) => dirty && !saving && current.pathname !== next.pathname,
    enableBeforeUnload: () => dirty,
    withResolver: true,
  });
  return (
    <>
      <ConfirmDialog
        open={blocker.status === 'blocked'}
        onOpenChange={(open) => {
          if (!open) blocker.reset?.();
        }}
        title={t('settings.leaveTitle')}
        description={t('settings.leaveBody')}
        confirmLabel={t('settings.leave')}
        cancelLabel={t('settings.stay')}
        onConfirm={() => blocker.proceed?.()}
        confirmTestId="leave-unsaved"
      />
      <AnimatePresence>
        {dirty ? (
          <m.div
            key="bar"
            data-testid="unsaved-bar"
            initial={reduced ? false : { y: 24, opacity: 0 }}
            animate={{ y: 0, opacity: 1 }}
            exit={reduced ? { opacity: 0 } : { y: 24, opacity: 0 }}
            transition={snappy}
            className="fixed inset-x-3 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-30 mx-auto flex max-w-xl flex-wrap items-center gap-2 rounded-2xl bg-card p-3 shadow-xl ring-1 ring-foreground/10 md:bottom-6"
          >
            <output className="mr-auto min-w-0 text-sm">
              {error || failed ? (
                <span className="text-destructive">{error ?? t('settings.saveFailed')}</span>
              ) : (
                <span className="font-medium text-warning-soft-foreground">
                  {t('settings.unsaved')}
                </span>
              )}
            </output>
            <Button type="button" variant="ghost" size="sm" onClick={onDiscard} disabled={saving}>
              {t('settings.discard')}
            </Button>
            <Button
              type="submit"
              variant="brand"
              size="sm"
              disabled={saving}
              data-testid={saveTestId}
            >
              {saving ? t('settings.saving') : saveLabel}
            </Button>
          </m.div>
        ) : null}
      </AnimatePresence>
    </>
  );
}
