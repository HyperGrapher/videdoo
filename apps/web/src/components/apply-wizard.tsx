import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { FunctionReturnType } from 'convex/server';
import { useMutation } from 'convex/react';
import { CheckCircle2Icon, Loader2Icon, TriangleAlertIcon, Trash2Icon } from 'lucide-react';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import {
  ABOUT_MAX_WORDS,
  ABOUT_MIN_WORDS,
  HEADLINE_MAX,
  HEADLINE_MIN,
  MAX_CREDENTIALS,
  MAX_SPOKEN_LANGUAGES,
  MAX_TEACHING_LANGUAGES,
  SPECIALTIES,
  SPOKEN_LEVELS,
  TEACHING_LEVELS,
  TEACHER_TYPES,
  countWords,
  teacherApplicationSchema,
  type SpokenLevel,
  type TeacherApplicationInput,
  type TeachingLevel,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
  FieldLegend,
  FieldSet,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { FadeIn } from '@videdoo/ui/motion';
import { ProgressBar, Stepper } from '@videdoo/ui/patterns';
import { errorCode } from '~/lib/errors';
import { useLanguageNames } from '~/lib/language-names';
import { FileUpload } from './file-upload';
import { LanguageLevels } from './language-levels';

type Mine = FunctionReturnType<typeof api.teacherApplications.mine>;
export type ApplicationDraft = NonNullable<Mine['application']>;

type StepId = 'type' | 'profile' | 'media' | 'credentials' | 'review';

/** The fields each step checks before it lets the teacher continue. */
const STEP_FIELDS: Record<StepId, (keyof TeacherApplicationInput)[]> = {
  type: ['type', 'teachingLanguages'],
  profile: ['headline', 'about', 'specialties', 'spokenLanguages'],
  media: ['photoKey', 'introVideoKey'],
  credentials: ['credentialKeys'],
  review: [],
};

function initialValues(draft: ApplicationDraft | null): Partial<TeacherApplicationInput> {
  return {
    type: draft?.type,
    teachingLanguages: draft?.teachingLanguages ?? [],
    spokenLanguages: draft?.spokenLanguages ?? [],
    headline: draft?.headline ?? '',
    about: draft?.about ?? '',
    specialties: draft?.specialties ?? [],
    photoKey: draft?.photoKey ?? '',
    introVideoKey: draft?.introVideoKey ?? '',
    credentialKeys: draft?.credentials.map((c) => c.key) ?? [],
  };
}

type DraftState = 'idle' | 'saving' | 'saved' | 'failed';

/**
 * The application wizard (plan/08 and spec §9.10): up to five short steps with a stepper, a
 * progress bar and a draft indicator, saved as a draft on every "Continue".
 */
export function ApplyWizard({ draft }: { draft: ApplicationDraft | null }) {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const saveDraft = useMutation(api.teacherApplications.saveDraft);
  const submit = useMutation(api.teacherApplications.submit);
  const [stepIndex, setStepIndex] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [attempted, setAttempted] = useState<StepId[]>([]);
  const [draftState, setDraftState] = useState<DraftState>('idle');
  const [credentialNames, setCredentialNames] = useState<Record<string, string>>(
    Object.fromEntries((draft?.credentials ?? []).map((c) => [c.key, c.name])),
  );

  const { control, register, trigger, getValues, setValue, formState } =
    useForm<TeacherApplicationInput>({
      resolver: zodResolver(teacherApplicationSchema),
      defaultValues: initialValues(draft) as TeacherApplicationInput,
      // Validated live, but errors are shown only after "Continue" was pressed on the step: messages
      // that appear when a field loses focus would move the button away from under the pointer.
      mode: 'onChange',
    });

  const type = useWatch({ control, name: 'type' });
  const steps: StepId[] = [
    'type',
    'profile',
    'media',
    ...(type === 'professional' ? (['credentials'] as const) : []),
    'review',
  ];
  const step = steps[Math.min(stepIndex, steps.length - 1)]!;
  const errors = attempted.includes(step) ? formState.errors : {};

  async function persist() {
    const v = getValues();
    setDraftState('saving');
    try {
      await saveDraftOf(v);
      setDraftState('saved');
    } catch (error) {
      setDraftState('failed');
      throw error;
    }
  }

  async function saveDraftOf(v: TeacherApplicationInput) {
    await saveDraft({
      ...(v.type ? { type: v.type } : {}),
      teachingLanguages: v.teachingLanguages,
      spokenLanguages: v.spokenLanguages,
      headline: v.headline,
      about: v.about,
      specialties: v.specialties,
      ...(v.photoKey ? { photoKey: v.photoKey } : {}),
      ...(v.introVideoKey ? { introVideoKey: v.introVideoKey } : {}),
      credentialKeys: type === 'professional' ? v.credentialKeys : [],
    });
  }

  async function next() {
    setMessage(null);
    setAttempted((list) => (list.includes(step) ? list : [...list, step]));
    const valid = await trigger(STEP_FIELDS[step]);
    if (!valid) return;
    setBusy(true);
    try {
      await persist();
      setStepIndex((i) => i + 1);
    } catch {
      setMessage(t('apply.errors.saveFailed'));
    } finally {
      setBusy(false);
    }
  }

  async function send() {
    setMessage(null);
    setBusy(true);
    try {
      await persist();
      await submit({});
    } catch (error) {
      setMessage(
        t(
          errorCode(error) === 'INCOMPLETE'
            ? 'apply.errors.incomplete'
            : 'apply.errors.submitFailed',
        ),
      );
    } finally {
      setBusy(false);
    }
  }

  const aboutErrorKey = errors.about?.message;
  const aboutWords = countWords(useWatch({ control, name: 'about' }) ?? '');

  const current = Math.min(stepIndex, steps.length - 1);

  return (
    <Card>
      <CardContent className="flex flex-col gap-5">
        <div className="flex flex-col gap-1">
          <h1 className="text-title font-semibold tracking-tight">{t('apply.title')}</h1>
          <p className="text-sm text-muted-foreground">{t('apply.intro')}</p>
        </div>
        <div className="flex flex-col gap-3" data-testid="apply-step">
          <Stepper
            label={t('apply.stepsLabel')}
            current={current}
            steps={steps.map((id) => ({ id, label: t(`apply.steps.${id}`) }))}
          />
          <ProgressBar
            value={current + 1}
            max={steps.length}
            label={t('apply.progress')}
            valueText={t('patterns.stepOf', { current: current + 1, total: steps.length })}
          />
          <DraftIndicator state={draftState} saved={!!draft} />
        </div>
        <FadeIn key={step}>
          <form
            noValidate
            className="flex flex-col gap-6"
            onSubmit={(event) => event.preventDefault()}
          >
            {step === 'type' ? (
              <FieldGroup>
                <Controller
                  control={control}
                  name="type"
                  render={({ field }) => (
                    <FieldSet aria-invalid={!!errors.type}>
                      <FieldLegend variant="label">{t('apply.type.legend')}</FieldLegend>
                      <div className="grid gap-3 sm:grid-cols-2">
                        {TEACHER_TYPES.map((value) => (
                          <label
                            key={value}
                            className="group grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 rounded-lg border p-3 has-[:checked]:border-primary has-[:checked]:bg-brand-soft has-[:focus-visible]:ring-2 has-[:focus-visible]:ring-ring"
                          >
                            <input
                              type="radio"
                              name="teacher-type"
                              value={value}
                              checked={field.value === value}
                              onChange={() => field.onChange(value)}
                              className="row-span-2 mt-1 accent-primary"
                            />
                            <span className="font-medium">{t(`apply.type.${value}`)}</span>
                            <span className="text-sm text-muted-foreground group-has-[:checked]:text-brand-soft-foreground">
                              {t(`apply.type.${value}Hint`)}
                            </span>
                          </label>
                        ))}
                      </div>
                      {errors.type ? <FieldError>{t('apply.errors.type')}</FieldError> : null}
                    </FieldSet>
                  )}
                />
                <Controller
                  control={control}
                  name="teachingLanguages"
                  render={({ field }) => (
                    <LanguageLevels<TeachingLevel>
                      idPrefix="teach"
                      legend={t('apply.teaching.legend')}
                      hint={t('apply.teaching.hint', { max: MAX_TEACHING_LANGUAGES })}
                      value={field.value ?? []}
                      onChange={field.onChange}
                      levels={TEACHING_LEVELS.map((value) => ({
                        value,
                        label: t(`apply.levels.${value}`),
                      }))}
                      defaultLevel="native"
                      max={MAX_TEACHING_LANGUAGES}
                      levelLabel={(language) => t('apply.teaching.level', { language })}
                      error={
                        errors.teachingLanguages
                          ? t('apply.errors.teachingLanguages', { max: MAX_TEACHING_LANGUAGES })
                          : undefined
                      }
                    />
                  )}
                />
              </FieldGroup>
            ) : null}

            {step === 'profile' ? (
              <FieldGroup>
                <Field data-invalid={!!errors.headline}>
                  <FieldLabel htmlFor="headline">{t('apply.headline.label')}</FieldLabel>
                  <Input
                    id="headline"
                    placeholder={t('apply.headline.placeholder')}
                    aria-invalid={!!errors.headline}
                    aria-describedby="headline-hint"
                    {...register('headline')}
                  />
                  <FieldDescription id="headline-hint">
                    {t('apply.headline.hint', { min: HEADLINE_MIN, max: HEADLINE_MAX })}
                  </FieldDescription>
                  {errors.headline ? (
                    <FieldError>
                      {t('apply.errors.headline', { min: HEADLINE_MIN, max: HEADLINE_MAX })}
                    </FieldError>
                  ) : null}
                </Field>
                <Field data-invalid={!!errors.about}>
                  <FieldLabel htmlFor="about">{t('apply.about.label')}</FieldLabel>
                  <Textarea
                    id="about"
                    rows={8}
                    aria-invalid={!!errors.about}
                    aria-describedby="about-hint"
                    {...register('about')}
                  />
                  <FieldDescription id="about-hint">
                    {t('apply.about.hint', { min: ABOUT_MIN_WORDS, max: ABOUT_MAX_WORDS })}{' '}
                    <span data-testid="about-count">
                      {t('apply.about.count', { count: aboutWords })}
                    </span>
                  </FieldDescription>
                  {errors.about ? (
                    <FieldError>
                      {t(
                        aboutErrorKey === 'about_too_long'
                          ? 'apply.errors.about_too_long'
                          : 'apply.errors.about_too_short',
                        { min: ABOUT_MIN_WORDS, max: ABOUT_MAX_WORDS },
                      )}
                    </FieldError>
                  ) : null}
                </Field>
                <Controller
                  control={control}
                  name="specialties"
                  render={({ field }) => (
                    <FieldSet aria-invalid={!!errors.specialties}>
                      <FieldLegend variant="label">{t('apply.specialties.legend')}</FieldLegend>
                      <FieldDescription>{t('apply.specialties.hint')}</FieldDescription>
                      <div className="flex flex-wrap gap-4">
                        {SPECIALTIES.map((value) => (
                          <Field key={value} orientation="horizontal" className="w-auto">
                            <Checkbox
                              id={`specialty-${value}`}
                              checked={(field.value ?? []).includes(value)}
                              onCheckedChange={(checked) =>
                                field.onChange(
                                  checked
                                    ? [...(field.value ?? []), value]
                                    : (field.value ?? []).filter((item) => item !== value),
                                )
                              }
                            />
                            <FieldLabel htmlFor={`specialty-${value}`}>
                              {t(`teachers.specialties.${value}`)}
                            </FieldLabel>
                          </Field>
                        ))}
                      </div>
                      {errors.specialties ? (
                        <FieldError>{t('apply.errors.specialties')}</FieldError>
                      ) : null}
                    </FieldSet>
                  )}
                />
                <Controller
                  control={control}
                  name="spokenLanguages"
                  render={({ field }) => (
                    <LanguageLevels<SpokenLevel>
                      idPrefix="speak"
                      legend={t('apply.spoken.legend')}
                      hint={t('apply.spoken.hint', { max: MAX_SPOKEN_LANGUAGES })}
                      value={field.value ?? []}
                      onChange={field.onChange}
                      levels={SPOKEN_LEVELS.map((value) => ({
                        value,
                        label: t(`apply.levels.${value}`),
                      }))}
                      defaultLevel="B2"
                      max={MAX_SPOKEN_LANGUAGES}
                      levelLabel={(language) => t('apply.spoken.level', { language })}
                    />
                  )}
                />
              </FieldGroup>
            ) : null}

            {step === 'media' ? (
              <FieldGroup>
                <div>
                  <FileUpload
                    purpose="photo"
                    label={t('apply.photo.label')}
                    hint={t('apply.photo.hint')}
                    hasFile={!!getValues('photoKey')}
                    previewUrl={draft?.photoUrl ?? null}
                    previewAlt={t('apply.photo.alt')}
                    invalid={!!errors.photoKey}
                    onUploaded={(key) => setValue('photoKey', key, { shouldValidate: true })}
                  />
                  {errors.photoKey ? <FieldError>{t('apply.errors.photo')}</FieldError> : null}
                </div>
                <div>
                  <FileUpload
                    purpose="introVideo"
                    label={t('apply.video.label')}
                    hint={t('apply.video.hint')}
                    hasFile={!!getValues('introVideoKey')}
                    invalid={!!errors.introVideoKey}
                    onUploaded={(key) => setValue('introVideoKey', key, { shouldValidate: true })}
                  />
                  {errors.introVideoKey ? <FieldError>{t('apply.errors.video')}</FieldError> : null}
                </div>
              </FieldGroup>
            ) : null}

            {step === 'credentials' ? (
              <FieldGroup>
                <p className="text-sm text-muted-foreground">
                  {t('apply.credentials.body', { max: MAX_CREDENTIALS })}
                </p>
                <Controller
                  control={control}
                  name="credentialKeys"
                  render={({ field }) => {
                    const keys = field.value ?? [];
                    return (
                      <div className="flex flex-col gap-3">
                        {keys.length > 0 ? (
                          <ul
                            aria-label={t('apply.credentials.list')}
                            className="flex flex-col gap-2"
                          >
                            {keys.map((key) => (
                              <li
                                key={key}
                                className="flex items-center justify-between gap-2 rounded-lg border p-2 text-sm"
                              >
                                <span className="truncate">
                                  {credentialNames[key] ?? key.split('/').pop()}
                                </span>
                                <Button
                                  type="button"
                                  variant="ghost"
                                  size="icon"
                                  aria-label={t('apply.credentials.remove', {
                                    name: credentialNames[key] ?? key.split('/').pop(),
                                  })}
                                  onClick={() => field.onChange(keys.filter((k) => k !== key))}
                                >
                                  <Trash2Icon aria-hidden="true" />
                                </Button>
                              </li>
                            ))}
                          </ul>
                        ) : null}
                        <FileUpload
                          purpose="credential"
                          label={t('apply.credentials.title')}
                          buttonLabel={t('apply.credentials.add')}
                          disabled={keys.length >= MAX_CREDENTIALS}
                          invalid={!!errors.credentialKeys}
                          onUploaded={(key, name) => {
                            setCredentialNames((prev) => ({ ...prev, [key]: name }));
                            field.onChange([...keys, key]);
                          }}
                        />
                        {errors.credentialKeys ? (
                          <FieldError>{t('apply.errors.credentials')}</FieldError>
                        ) : null}
                      </div>
                    );
                  }}
                />
              </FieldGroup>
            ) : null}

            {step === 'review' ? (
              <>
                <Review values={getValues()} names={names} credentialNames={credentialNames} />
                <TechCheckNote check={draft?.techCheck} />
              </>
            ) : null}
            {message ? (
              <p role="alert" className="text-sm text-destructive">
                {message}
              </p>
            ) : null}

            <div className="flex flex-wrap items-center gap-2 border-t pt-4">
              {stepIndex > 0 ? (
                <Button
                  type="button"
                  variant="outline"
                  disabled={busy}
                  onClick={() => {
                    setMessage(null);
                    setStepIndex((i) => i - 1);
                  }}
                >
                  {t('apply.back')}
                </Button>
              ) : null}
              {step === 'review' ? (
                <Button type="button" variant="brand" disabled={busy} onClick={() => void send()}>
                  {busy ? t('apply.saving') : t('apply.submit')}
                </Button>
              ) : (
                <Button type="button" variant="brand" disabled={busy} onClick={() => void next()}>
                  {busy ? t('apply.saving') : t('apply.next')}
                </Button>
              )}
            </div>
          </form>
        </FadeIn>
      </CardContent>
    </Card>
  );
}

/** Whether the answers so far are kept: "Saving", "Draft saved", or that the save failed. */
function DraftIndicator({ state, saved }: { state: DraftState; saved: boolean }) {
  const { t } = useTranslation('common');
  return (
    <output
      className="flex items-center gap-1.5 text-small text-muted-foreground"
      data-testid="draft-state"
    >
      {state === 'saving' ? (
        <>
          <Loader2Icon
            aria-hidden="true"
            className="size-3.5 animate-spin motion-reduce:animate-none"
          />
          {t('apply.draft.saving')}
        </>
      ) : state === 'saved' ? (
        <>
          <CheckCircle2Icon aria-hidden="true" className="size-3.5 text-success" />
          {t('apply.draft.saved')}
        </>
      ) : state === 'failed' ? (
        <span className="flex items-center gap-1.5 text-destructive">
          <TriangleAlertIcon aria-hidden="true" className="size-3.5" />
          {t('apply.draft.failed')}
        </span>
      ) : saved ? (
        t('apply.draft.resumed')
      ) : (
        t('apply.draft.hint')
      )}
    </output>
  );
}

function Review({
  values,
  names,
  credentialNames,
}: {
  values: TeacherApplicationInput;
  names: (code: string) => string;
  credentialNames: Record<string, string>;
}) {
  const { t } = useTranslation('common');
  const level = (code: string) => t(`apply.levels.${code}`);
  const languages = (items: { code: string; level: string }[]) =>
    items.length === 0
      ? t('apply.review.none')
      : items.map((item) => `${names(item.code)} (${level(item.level)})`).join(', ');
  const rows: [string, React.ReactNode][] = [
    [t('apply.review.type'), values.type ? t(`teachers.types.${values.type}`) : ''],
    [t('apply.review.teaches'), languages(values.teachingLanguages ?? [])],
    [t('apply.review.speaks'), languages(values.spokenLanguages ?? [])],
    [t('apply.review.headline'), values.headline],
    [
      t('apply.review.about'),
      <span key="about" className="whitespace-pre-line">
        {values.about}
      </span>,
    ],
    [
      t('apply.review.specialties'),
      (values.specialties ?? []).map((s) => t(`teachers.specialties.${s}`)).join(', '),
    ],
    [
      t('apply.review.photo'),
      values.photoKey ? t('apply.upload.existing') : t('apply.review.none'),
    ],
    [
      t('apply.review.video'),
      values.introVideoKey ? t('apply.upload.existing') : t('apply.review.none'),
    ],
  ];
  if (values.type === 'professional') {
    rows.push([
      t('apply.review.credentials'),
      (values.credentialKeys ?? [])
        .map((k) => credentialNames[k] ?? k.split('/').pop())
        .join(', ') || t('apply.review.none'),
    ]);
  }
  return (
    <div className="flex flex-col gap-3">
      <h2 className="text-lg font-semibold">{t('apply.review.title')}</h2>
      <p className="text-sm text-muted-foreground">{t('apply.review.body')}</p>
      <dl
        className="grid gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]"
        data-testid="apply-review"
      >
        {rows.map(([label, value]) => (
          <div key={label} className="contents">
            <dt className="font-medium">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** What the desktop app's tech check found. Optional for now: it never blocks the submission. */
function TechCheckNote({
  check,
}: {
  check: { passedAt: number; uploadMbps: number; turnOk: boolean } | undefined;
}) {
  const { t, i18n } = useTranslation('common');
  return (
    <section
      aria-labelledby="tech-check-title"
      data-testid="tech-check-note"
      className="flex flex-col gap-2 rounded-lg border p-3 text-sm"
    >
      <h3 id="tech-check-title" className="font-medium">
        {t('apply.techCheck.title')}
      </h3>
      {check ? (
        <p>
          {t('apply.techCheck.done', {
            date: new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium' }).format(
              check.passedAt,
            ),
            mbps: check.uploadMbps,
          })}
        </p>
      ) : (
        <>
          <p className="text-muted-foreground">{t('apply.techCheck.todo')}</p>
          <a
            href="videdoo://tech-check"
            className="self-start text-brand-soft-foreground underline underline-offset-4"
          >
            {t('apply.techCheck.open')}
          </a>
        </>
      )}
    </section>
  );
}
