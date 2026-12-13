import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  AlertDialog,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@videdoo/ui/components/ui/alert-dialog';
import { Button } from '@videdoo/ui/components/ui/button';

/**
 * Confirms a destructive or money-moving action (spec §5), with the amount in the title ("Pay 20
 * credits?"). Focus starts on Cancel for destructive actions, so Enter does not delete by
 * accident, and on the main button otherwise; it returns to the trigger on close. While
 * `onConfirm` runs, both buttons wait; the dialog closes when it resolves and stays open when it
 * throws (show the error in `children` or a toast).
 */
export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel,
  cancelLabel,
  tone = 'destructive',
  onConfirm,
  children,
  confirmTestId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: React.ReactNode;
  description?: React.ReactNode;
  confirmLabel: React.ReactNode;
  cancelLabel?: React.ReactNode;
  /** `brand` for money-moving actions that are not destructive (pay, request a payout). */
  tone?: 'destructive' | 'brand';
  onConfirm: () => void | Promise<void>;
  children?: React.ReactNode;
  /** `data-testid` of the main button. */
  confirmTestId?: string;
}) {
  const { t } = useTranslation('common');
  const [pending, setPending] = useState(false);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);

  const confirm = async () => {
    setPending(true);
    try {
      await onConfirm();
      onOpenChange(false);
    } catch {
      // The caller reports the error; the dialog stays open so the user can try again.
    } finally {
      setPending(false);
    }
  };

  return (
    <AlertDialog open={open} onOpenChange={(next) => (pending ? undefined : onOpenChange(next))}>
      <AlertDialogContent
        data-testid="confirm-dialog"
        initialFocus={tone === 'destructive' ? cancelRef : confirmRef}
      >
        <AlertDialogHeader>
          <AlertDialogTitle>{title}</AlertDialogTitle>
          {description ? <AlertDialogDescription>{description}</AlertDialogDescription> : null}
        </AlertDialogHeader>
        {children}
        <AlertDialogFooter>
          <AlertDialogCancel ref={cancelRef} disabled={pending}>
            {cancelLabel ?? t('patterns.confirm.cancel')}
          </AlertDialogCancel>
          <Button
            ref={confirmRef}
            variant={tone === 'destructive' ? 'destructive' : 'brand'}
            disabled={pending}
            aria-busy={pending || undefined}
            data-testid={confirmTestId}
            onClick={() => void confirm()}
          >
            {pending ? t('patterns.confirm.working') : confirmLabel}
          </Button>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  );
}
