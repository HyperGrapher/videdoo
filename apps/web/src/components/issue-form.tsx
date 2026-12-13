import { zodResolver } from '@hookform/resolvers/zod';
import type { Id } from '@videdoo/backend/dataModel';
import { useState } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import {
  ISSUE_PROPOSALS,
  ISSUE_REASONS,
  PARTIAL_REFUND_PCT,
  type IssueProposal,
  type IssueReason,
} from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Field, FieldError, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { OptionSelect } from '~/components/option-select';
import { SlotPicker } from '~/components/slot-picker';

export interface IssueFormValues {
  reason: IssueReason;
  proposal: IssueProposal;
  partialPct?: number;
  rescheduleStartsAt?: number;
  note: string;
}

const schema = z
  .object({
    reason: z.enum(ISSUE_REASONS),
    proposal: z.enum(ISSUE_PROPOSALS),
    partialPct: z.preprocess(
      (value) =>
        value === '' || value === undefined || value === null ? undefined : Number(value),
      z.number().int().min(PARTIAL_REFUND_PCT.min).max(PARTIAL_REFUND_PCT.max).optional(),
    ),
    note: z.string().max(500),
  })
  .superRefine((value, ctx) => {
    if (value.proposal === 'partial_refund' && value.partialPct === undefined) {
      ctx.addIssue({ code: 'custom', path: ['partialPct'], message: 'required' });
    }
  });
type FormInput = z.input<typeof schema>;

interface IssueFormProps {
  /** `open`: a new issue (asks the reason); `counter`: answers with another proposal; `decide`: an admin's decision. */
  mode: 'open' | 'counter' | 'decide';
  /** For the reschedule proposal: the lesson's teacher and length. */
  teacherId: Id<'users'>;
  durationMin: number;
  idPrefix: string;
  busy: boolean;
  onSubmit: (values: IssueFormValues) => Promise<void> | void;
  onCancel?: () => void;
}

/** The reason, what you propose, and a note: the form of an issue, a counter-proposal and an admin decision. */
export function IssueForm({
  mode,
  teacherId,
  durationMin,
  idPrefix,
  busy,
  onSubmit,
  onCancel,
}: IssueFormProps) {
  const { t } = useTranslation('common');
  const [slot, setSlot] = useState<number | null>(null);
  const [slotMissing, setSlotMissing] = useState(false);
  const {
    register,
    control,
    handleSubmit,
    formState: { errors },
  } = useForm<FormInput, unknown, z.output<typeof schema>>({
    resolver: zodResolver(schema),
    defaultValues: { reason: 'technical', proposal: 'partial_refund', partialPct: 50, note: '' },
  });
  const proposal = useWatch({ control, name: 'proposal' });

  return (
    <form
      className="flex flex-col gap-3"
      data-testid="issue-form"
      onSubmit={handleSubmit(async (values) => {
        if (values.proposal === 'reschedule' && slot === null) {
          setSlotMissing(true);
          return;
        }
        setSlotMissing(false);
        await onSubmit({
          reason: values.reason,
          proposal: values.proposal,
          ...(values.proposal === 'partial_refund' && values.partialPct !== undefined
            ? { partialPct: values.partialPct }
            : {}),
          ...(values.proposal === 'reschedule' && slot !== null
            ? { rescheduleStartsAt: slot }
            : {}),
          note: values.note,
        });
      })}
    >
      {mode === 'open' ? (
        <Field>
          <FieldLabel htmlFor={`${idPrefix}-reason`}>{t('issues.reason')}</FieldLabel>
          <Controller
            control={control}
            name="reason"
            render={({ field }) => (
              <OptionSelect
                id={`${idPrefix}-reason`}
                value={field.value}
                onChange={field.onChange}
                options={ISSUE_REASONS.map((value) => ({
                  value,
                  label: t(`issues.reasons.${value}`),
                }))}
              />
            )}
          />
        </Field>
      ) : null}
      <Field>
        <FieldLabel htmlFor={`${idPrefix}-proposal`}>
          {t(mode === 'decide' ? 'issues.decision' : 'issues.proposalLabel')}
        </FieldLabel>
        <Controller
          control={control}
          name="proposal"
          render={({ field }) => (
            <OptionSelect
              id={`${idPrefix}-proposal`}
              value={field.value}
              onChange={field.onChange}
              options={ISSUE_PROPOSALS.map((value) => ({
                value,
                label: t(`issues.proposals.${value}`),
              }))}
            />
          )}
        />
      </Field>
      {proposal === 'partial_refund' ? (
        <Field data-invalid={errors.partialPct ? true : undefined}>
          <FieldLabel htmlFor={`${idPrefix}-pct`}>{t('issues.partialPct')}</FieldLabel>
          <Input
            id={`${idPrefix}-pct`}
            type="number"
            min={PARTIAL_REFUND_PCT.min}
            max={PARTIAL_REFUND_PCT.max}
            inputMode="numeric"
            aria-invalid={errors.partialPct ? true : undefined}
            {...register('partialPct')}
          />
          {errors.partialPct ? (
            <FieldError>{t('issues.partialPctError', PARTIAL_REFUND_PCT)}</FieldError>
          ) : null}
        </Field>
      ) : null}
      {proposal === 'reschedule' ? (
        <div className="flex flex-col gap-2">
          <p className="text-sm">{t('issues.rescheduleInfo')}</p>
          <SlotPicker
            teacherId={teacherId}
            durationMin={durationMin}
            selected={slot}
            onSelect={setSlot}
            idPrefix={`${idPrefix}-slot`}
          />
          {slotMissing ? (
            <p className="text-sm text-destructive" role="alert">
              {t('issues.slotMissing')}
            </p>
          ) : null}
        </div>
      ) : null}
      <Field data-invalid={errors.note ? true : undefined}>
        <FieldLabel htmlFor={`${idPrefix}-note`}>{t('issues.note')}</FieldLabel>
        <Textarea
          id={`${idPrefix}-note`}
          rows={3}
          maxLength={500}
          aria-invalid={errors.note ? true : undefined}
          {...register('note')}
        />
        <p className="text-xs text-muted-foreground">{t('issues.noteHint')}</p>
      </Field>
      <div className="flex flex-wrap gap-2">
        <Button type="submit" size="sm" disabled={busy} data-testid="issue-submit">
          {t(
            mode === 'open'
              ? 'issues.submitOpen'
              : mode === 'counter'
                ? 'issues.submitCounter'
                : 'issues.submitDecide',
          )}
        </Button>
        {onCancel ? (
          <Button type="button" size="sm" variant="outline" onClick={onCancel}>
            {t('lessons.keep')}
          </Button>
        ) : null}
      </div>
    </form>
  );
}
