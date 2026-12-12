import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { useMutation } from 'convex/react';
import { useMemo, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  DISPLAY_CURRENCIES,
  accountSettingsSchema,
  type AccountSettingsInput,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Field, FieldError, FieldGroup, FieldLabel } from '@videdoo/ui/components/ui/field';
import { applyLanguage, languageOptions } from '~/lib/language';
import { OptionSelect } from './option-select';

/** Language, time zone and display currency (the account section of /app/settings). */
export function PreferencesForm({ initial }: { initial: AccountSettingsInput }) {
  const { t } = useTranslation('common');
  const updateSettings = useMutation(api.users.updateSettings);
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');

  const { control, handleSubmit, formState } = useForm<AccountSettingsInput>({
    resolver: zodResolver(accountSettingsSchema),
    defaultValues: initial,
  });

  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone');
    const list = all.includes(initial.timeZone) ? all : [initial.timeZone, ...all];
    return list.map((value) => ({ value, label: value.replaceAll('_', ' ') }));
  }, [initial.timeZone]);

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit(async (values) => {
        setStatus('idle');
        try {
          await updateSettings(values);
          applyLanguage(values.uiLanguage);
          setStatus('saved');
        } catch {
          setStatus('failed');
        }
      })}
    >
      <FieldGroup>
        <Controller
          control={control}
          name="uiLanguage"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="pref-language">{t('settings.language')}</FieldLabel>
              <OptionSelect
                id="pref-language"
                value={field.value}
                options={languageOptions as { value: 'tr' | 'en'; label: string }[]}
                onChange={field.onChange}
              />
            </Field>
          )}
        />
        <Controller
          control={control}
          name="timeZone"
          render={({ field, fieldState }) => (
            <Field data-invalid={fieldState.invalid}>
              <FieldLabel htmlFor="pref-timezone">{t('settings.timeZone')}</FieldLabel>
              <OptionSelect
                id="pref-timezone"
                value={field.value}
                options={zones}
                onChange={field.onChange}
                aria-invalid={fieldState.invalid}
              />
              {fieldState.error ? <FieldError>{t('form.required')}</FieldError> : null}
            </Field>
          )}
        />
        <Controller
          control={control}
          name="displayCurrency"
          render={({ field }) => (
            <Field>
              <FieldLabel htmlFor="pref-currency">{t('settings.currency')}</FieldLabel>
              <OptionSelect
                id="pref-currency"
                value={field.value}
                options={DISPLAY_CURRENCIES.map((value) => ({ value, label: value }))}
                onChange={field.onChange}
              />
            </Field>
          )}
        />
      </FieldGroup>
      <div className="flex items-center gap-3">
        <Button type="submit" disabled={formState.isSubmitting}>
          {t('settings.save')}
        </Button>
        <output className="text-sm text-muted-foreground">
          {status === 'saved' ? t('settings.saved') : null}
          {status === 'failed' ? t('settings.saveFailed') : null}
        </output>
      </div>
    </form>
  );
}
