import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { useMutation } from 'convex/react';
import { useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { zonedTimeToUtc } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@videdoo/ui/components/ui/dialog';
import { Field, FieldError, FieldGroup, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { toast } from '@videdoo/ui/components/ui/toast';
import { OptionSelect } from '~/components/option-select';

const exceptionSchema = z
  .object({
    kind: z.enum(['unavailable', 'extra']),
    from: z.string().min(1),
    to: z.string().min(1),
  })
  .refine((v) => v.to > v.from, { path: ['to'], message: 'order' });
type ExceptionForm = z.infer<typeof exceptionSchema>;

/** "2026-06-03T10:30" typed in the teacher's zone to a UTC instant. */
function localInputToUtc(value: string, timeZone: string): number {
  const [date, clock] = value.split('T') as [string, string];
  const [y, m, d] = date.split('-').map(Number) as [number, number, number];
  const [h, min] = clock.split(':').map(Number) as [number, number];
  return zonedTimeToUtc(y, m, d, h * 60 + min, timeZone);
}

/** Add a day off or extra hours (the form of the old Exceptions card, in a dialog). */
export function ExceptionDialog({
  open,
  onOpenChange,
  timeZone,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  timeZone: string;
}) {
  const { t } = useTranslation('common');
  const add = useMutation(api.availability.addException);
  const [failed, setFailed] = useState(false);
  const { control, handleSubmit, register, reset, formState } = useForm<ExceptionForm>({
    resolver: zodResolver(exceptionSchema),
    defaultValues: { kind: 'unavailable', from: '', to: '' },
  });

  const onSubmit = handleSubmit(async (values) => {
    setFailed(false);
    try {
      await add({
        kind: values.kind,
        startsAt: localInputToUtc(values.from, timeZone),
        endsAt: localInputToUtc(values.to, timeZone),
      });
      reset({ kind: values.kind, from: '', to: '' });
      onOpenChange(false);
      toast({ title: t('availability.exceptionAdded') });
    } catch {
      setFailed(true);
    }
  });

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="exception-dialog">
        <DialogHeader>
          <DialogTitle>{t('availability.addExceptionTitle')}</DialogTitle>
          <DialogDescription>
            {t('availability.exceptionsHint', { zone: timeZone })}
          </DialogDescription>
        </DialogHeader>
        <form onSubmit={onSubmit} className="flex flex-col gap-4" noValidate>
          <FieldGroup>
            <Controller
              control={control}
              name="kind"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="ex-kind">{t('availability.kindLabel')}</FieldLabel>
                  <OptionSelect
                    id="ex-kind"
                    value={field.value}
                    options={[
                      { value: 'unavailable', label: t('availability.kinds.unavailable') },
                      { value: 'extra', label: t('availability.kinds.extra') },
                    ]}
                    onChange={field.onChange}
                  />
                </Field>
              )}
            />
            <Field data-invalid={Boolean(formState.errors.from)}>
              <FieldLabel htmlFor="ex-from">{t('availability.from')}</FieldLabel>
              <Input
                id="ex-from"
                type="datetime-local"
                {...register('from')}
                aria-invalid={Boolean(formState.errors.from)}
              />
              {formState.errors.from ? <FieldError>{t('form.required')}</FieldError> : null}
            </Field>
            <Field data-invalid={Boolean(formState.errors.to)}>
              <FieldLabel htmlFor="ex-to">{t('availability.to')}</FieldLabel>
              <Input
                id="ex-to"
                type="datetime-local"
                {...register('to')}
                aria-invalid={Boolean(formState.errors.to)}
              />
              {formState.errors.to ? (
                <FieldError>
                  {formState.errors.to.message === 'order'
                    ? t('availability.errors.order')
                    : t('form.required')}
                </FieldError>
              ) : null}
            </Field>
          </FieldGroup>
          {failed ? (
            <p className="text-sm text-destructive" role="alert">
              {t('availability.failed')}
            </p>
          ) : null}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              {t('patterns.confirm.cancel')}
            </Button>
            <Button type="submit" variant="brand" disabled={formState.isSubmitting}>
              {t('availability.addException')}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
