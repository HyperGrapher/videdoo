import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import { useMutation } from 'convex/react';
import { PlusIcon, Trash2Icon } from 'lucide-react';
import { useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  LEARNABLE_LANGUAGES,
  LEARNING_LEVELS,
  MAX_LEARNING_ENTRIES,
  learningProfileSchema,
  type LearningEntry,
  type LearningProfileInput,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldSet,
} from '@videdoo/ui/components/ui/field';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { toast } from '@videdoo/ui/components/ui/toast';
import { OptionSelect } from './option-select';
import { SaveBar } from './save-bar';

interface LearningProfileFormProps {
  initial: LearningEntry[];
  submitLabel: string;
  onSaved?: () => void;
  /** Extra button next to Save, e.g. "Skip for now" on the welcome page. */
  secondaryAction?: React.ReactNode;
  /** Settings: Save only when changed, Discard, and a toast instead of the inline status. */
  saveBar?: boolean;
  /** The welcome wizard shows one part of each entry per step; all of it when left out. */
  step?: LearningStep;
  /** Replaces the Save row (the wizard's Back / Continue). `validate` checks the whole form. */
  renderActions?: (ctx: {
    submitting: boolean;
    validate: () => Promise<boolean>;
  }) => React.ReactNode;
}

export type LearningStep = 'languages' | 'level' | 'goals';

/** The learning profile (decision G4): languages, self-rated level and goals. Used by /app/welcome and /app/settings. */
export function LearningProfileForm({
  initial,
  submitLabel,
  onSaved,
  secondaryAction,
  saveBar = false,
  step,
  renderActions,
}: LearningProfileFormProps) {
  const shows = (part: LearningStep) => step === undefined || step === part;
  const { t, i18n } = useTranslation('common');
  const setLearningProfile = useMutation(api.users.setLearningProfile);
  const [saved, setSaved] = useState<'idle' | 'saved' | 'failed'>('idle');

  const { control, register, handleSubmit, formState, reset, trigger } =
    useForm<LearningProfileInput>({
      resolver: zodResolver(learningProfileSchema),
      defaultValues: { learning: initial },
    });
  const { fields, append, remove } = useFieldArray({ control, name: 'learning' });

  const languageNames = useMemo(() => {
    const names = new Intl.DisplayNames([i18n.language], { type: 'language' });
    return (code: string) => names.of(code) ?? code;
  }, [i18n.language]);
  const languageOptions = useMemo(
    () => LEARNABLE_LANGUAGES.map((value) => ({ value, label: languageNames(value) })),
    [languageNames],
  );
  const levelOptions = LEARNING_LEVELS.map((value) => ({
    value,
    label: t(`learning.levels.${value}`),
  }));

  const unusedLanguage = (used: string[]) =>
    LEARNABLE_LANGUAGES.find((code) => !used.includes(code));

  return (
    <form
      noValidate
      className="flex flex-col gap-4"
      onSubmit={handleSubmit(async (values) => {
        setSaved('idle');
        try {
          await setLearningProfile({ learning: values.learning });
          setSaved('saved');
          if (saveBar) {
            reset(values);
            toast({ title: t('settings.savedToast') });
          }
          onSaved?.();
        } catch {
          setSaved('failed');
        }
      })}
    >
      {fields.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('learning.empty')}</p>
      ) : null}

      {fields.map((field, index) => (
        <FieldSet key={field.id} className="rounded-lg border p-3">
          <FieldGroup>
            <div className="flex items-center justify-between gap-2">
              <legend className="text-sm font-medium">
                {step === 'level' || step === 'goals'
                  ? languageNames(field.language)
                  : t('learning.entry', { n: index + 1 })}
              </legend>
              {shows('languages') ? (
                <Controller
                  control={control}
                  name={`learning.${index}.language`}
                  render={({ field: languageField }) => (
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label={t('learning.remove', {
                        language: languageNames(languageField.value),
                      })}
                      onClick={() => remove(index)}
                    >
                      <Trash2Icon aria-hidden="true" />
                    </Button>
                  )}
                />
              ) : null}
            </div>
            <Controller
              control={control}
              name={`learning.${index}.language`}
              render={({ field: f, fieldState }) => (
                <Field data-invalid={fieldState.invalid} hidden={!shows('languages')}>
                  <FieldLabel htmlFor={`language-${index}`}>{t('learning.language')}</FieldLabel>
                  <OptionSelect
                    id={`language-${index}`}
                    value={f.value}
                    options={languageOptions}
                    onChange={f.onChange}
                  />
                </Field>
              )}
            />
            <Controller
              control={control}
              name={`learning.${index}.level`}
              render={({ field: f }) => (
                <Field hidden={!shows('level')}>
                  <FieldLabel htmlFor={`level-${index}`}>{t('learning.level')}</FieldLabel>
                  <OptionSelect
                    id={`level-${index}`}
                    value={f.value}
                    options={levelOptions}
                    onChange={f.onChange}
                  />
                  <FieldDescription>{t('learning.levelHint')}</FieldDescription>
                </Field>
              )}
            />
            <Field
              data-invalid={!!formState.errors.learning?.[index]?.goals}
              hidden={!shows('goals')}
            >
              <FieldLabel htmlFor={`goals-${index}`}>{t('learning.goals')}</FieldLabel>
              <Textarea
                id={`goals-${index}`}
                rows={2}
                placeholder={t('learning.goalsPlaceholder')}
                aria-invalid={!!formState.errors.learning?.[index]?.goals}
                {...register(`learning.${index}.goals`)}
              />
              {formState.errors.learning?.[index]?.goals ? (
                <FieldError>{t('learning.errors.goalsTooLong')}</FieldError>
              ) : null}
            </Field>
          </FieldGroup>
        </FieldSet>
      ))}

      {formState.errors.learning?.root ? (
        <p role="alert" className="text-sm text-destructive">
          {t('learning.errors.duplicate')}
        </p>
      ) : null}

      <div hidden={!shows('languages')}>
        <Button
          type="button"
          variant="outline"
          disabled={fields.length >= MAX_LEARNING_ENTRIES}
          onClick={() => {
            const language = unusedLanguage(fields.map((f) => f.language));
            if (language) append({ language, level: 'unsure' });
          }}
        >
          <PlusIcon aria-hidden="true" />
          {t('learning.add')}
        </Button>
      </div>

      {renderActions ? (
        renderActions({
          submitting: formState.isSubmitting,
          validate: () => trigger(),
        })
      ) : saveBar ? (
        <SaveBar
          dirty={formState.isDirty}
          saving={formState.isSubmitting}
          failed={saved === 'failed'}
          saveLabel={submitLabel}
          onDiscard={() => {
            setSaved('idle');
            reset();
          }}
        />
      ) : (
        <div className="flex flex-wrap items-center gap-2">
          <Button type="submit" disabled={formState.isSubmitting}>
            {submitLabel}
          </Button>
          {secondaryAction}
          <output className="text-sm text-muted-foreground">
            {saved === 'saved' ? t('settings.saved') : null}
            {saved === 'failed' ? t('settings.saveFailed') : null}
          </output>
        </div>
      )}
    </form>
  );
}
