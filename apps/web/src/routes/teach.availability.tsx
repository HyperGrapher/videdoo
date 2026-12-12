import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { formatDateTime, isValidTimeZone, validateRules, zonedTimeToUtc } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { OptionSelect } from '~/components/option-select';
import { errorCode } from '~/lib/errors';

export const Route = createFileRoute('/teach/availability')({ component: Availability });

const NOTICE_OPTIONS = [15, 30, 60, 120, 240, 480, 720, 1440];
const BUFFER_OPTIONS = [0, 5, 10, 15, 30, 60];
const time = z.string().regex(/^\d{2}:\d{2}$/);

const toMinutes = (value: string, isEnd = false) => {
  const [h, m] = value.split(':').map(Number) as [number, number];
  const minutes = h * 60 + m;
  // A window that ends at 00:00 ends at the end of that day.
  return isEnd && minutes === 0 ? 1440 : minutes;
};
const toTime = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

const scheduleSchema = z
  .object({
    timeZone: z.string().refine(isValidTimeZone),
    minNoticeMinutes: z.number(),
    bufferMinutes: z.number(),
    instantBooking: z.boolean(),
    rules: z.array(z.object({ weekday: z.number(), start: time, end: time })),
  })
  .superRefine((value, ctx) => {
    const problem = validateRules(
      value.rules.map((r) => ({
        weekday: r.weekday,
        startMinute: toMinutes(r.start),
        endMinute: toMinutes(r.end, true),
      })),
    );
    if (problem) ctx.addIssue({ code: 'custom', path: ['rules'], message: problem });
  });
type ScheduleForm = z.infer<typeof scheduleSchema>;

type Mine = NonNullable<ReturnType<typeof useQuery<typeof api.availability.getMine>>>;

function Availability() {
  const { t } = useTranslation('common');
  const mine = useQuery(api.availability.getMine);
  if (mine === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('availability.title')}</h1>
      <ScheduleCard mine={mine} />
      <ExceptionsCard mine={mine} />
    </>
  );
}

function initialValues(mine: Mine): ScheduleForm {
  return {
    timeZone: mine.timeZone,
    minNoticeMinutes: mine.minNoticeMinutes,
    bufferMinutes: mine.bufferMinutes,
    instantBooking: mine.instantBooking,
    rules: mine.rules.map((r) => ({
      weekday: r.weekday,
      start: toTime(r.startMinute),
      end: toTime(r.endMinute),
    })),
  };
}

function ScheduleCard({ mine }: { mine: Mine }) {
  const { t, i18n } = useTranslation('common');
  const save = useMutation(api.availability.save);
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');

  const { control, handleSubmit, register, reset, formState } = useForm<ScheduleForm>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: initialValues(mine),
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'rules' });
  const rules = useWatch({ control, name: 'rules' });
  const saved = JSON.stringify([
    mine.rules,
    mine.timeZone,
    mine.minNoticeMinutes,
    mine.bufferMinutes,
    mine.instantBooking,
  ]);
  useEffect(() => reset(initialValues(mine)), [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const zones = useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone');
    const list = all.includes(mine.timeZone) ? all : [mine.timeZone, ...all];
    return list.map((value) => ({ value, label: value.replaceAll('_', ' ') }));
  }, [mine.timeZone]);
  const weekdayName = useMemo(() => {
    const format = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', timeZone: 'UTC' });
    // 7 June 2026 is a Sunday.
    return (weekday: number) => format.format(Date.UTC(2026, 5, 7 + weekday));
  }, [i18n.language]);
  const minutesLabel = (value: number) =>
    value >= 60 && value % 60 === 0
      ? t('availability.hours', { count: value / 60 })
      : t('availability.minutes', { count: value });

  const onSubmit = handleSubmit(async (values) => {
    setStatus('idle');
    try {
      await save({
        timeZone: values.timeZone,
        minNoticeMinutes: values.minNoticeMinutes,
        bufferMinutes: values.bufferMinutes,
        instantBooking: values.instantBooking,
        rules: values.rules.map((r) => ({
          weekday: r.weekday,
          startMinute: toMinutes(r.start),
          endMinute: toMinutes(r.end, true),
        })),
      });
      setStatus('saved');
    } catch (error) {
      void errorCode(error);
      setStatus('failed');
    }
  });

  const rulesError = formState.errors.rules?.message ?? formState.errors.rules?.root?.message;
  // Weekdays in the order of the user's week: Monday first for both languages here.
  const order = [1, 2, 3, 4, 5, 6, 0];

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('availability.weekly')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent>
        <form
          onSubmit={onSubmit}
          className="flex flex-col gap-6"
          noValidate
          data-testid="availability-form"
        >
          <FieldGroup>
            <Controller
              control={control}
              name="timeZone"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="av-timezone">{t('availability.timeZone')}</FieldLabel>
                  <OptionSelect
                    id="av-timezone"
                    value={field.value}
                    options={zones}
                    onChange={field.onChange}
                  />
                  <FieldDescription>{t('availability.timeZoneHint')}</FieldDescription>
                </Field>
              )}
            />
            <Controller
              control={control}
              name="minNoticeMinutes"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="av-notice">{t('availability.notice')}</FieldLabel>
                  <OptionSelect
                    id="av-notice"
                    value={String(field.value)}
                    options={[...new Set([...NOTICE_OPTIONS, field.value])]
                      .sort((a, b) => a - b)
                      .map((value) => ({ value: String(value), label: minutesLabel(value) }))}
                    onChange={(value) => field.onChange(Number(value))}
                  />
                  <FieldDescription>{t('availability.noticeHint')}</FieldDescription>
                </Field>
              )}
            />
            <Controller
              control={control}
              name="bufferMinutes"
              render={({ field }) => (
                <Field>
                  <FieldLabel htmlFor="av-buffer">{t('availability.buffer')}</FieldLabel>
                  <OptionSelect
                    id="av-buffer"
                    value={String(field.value)}
                    options={[...new Set([...BUFFER_OPTIONS, field.value])]
                      .sort((a, b) => a - b)
                      .map((value) => ({ value: String(value), label: minutesLabel(value) }))}
                    onChange={(value) => field.onChange(Number(value))}
                  />
                  <FieldDescription>{t('availability.bufferHint')}</FieldDescription>
                </Field>
              )}
            />
            <Controller
              control={control}
              name="instantBooking"
              render={({ field }) => (
                <Field orientation="horizontal">
                  <Checkbox
                    id="av-instant"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                  <FieldLabel htmlFor="av-instant">{t('availability.instant')}</FieldLabel>
                </Field>
              )}
            />
            <FieldDescription>{t('availability.instantHint')}</FieldDescription>
          </FieldGroup>

          <div className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t('availability.weeklyHint')}</p>
            {order.map((weekday) => {
              const rows = fields
                .map((field, index) => ({ field, index }))
                .filter(({ index }) => rules?.[index]?.weekday === weekday);
              return (
                <fieldset
                  key={weekday}
                  className="flex flex-col gap-2 rounded-lg border p-3"
                  data-testid={`day-${weekday}`}
                >
                  <legend className="px-1 text-sm font-medium">{weekdayName(weekday)}</legend>
                  {rows.length === 0 ? (
                    <p className="text-sm text-muted-foreground">{t('availability.closed')}</p>
                  ) : null}
                  {rows.map(({ field, index }) => (
                    <div key={field.id} className="flex flex-wrap items-end gap-2">
                      <Field className="w-auto">
                        <FieldLabel htmlFor={`start-${field.id}`}>
                          {t('availability.from')}
                        </FieldLabel>
                        <Input
                          id={`start-${field.id}`}
                          type="time"
                          step={1800}
                          {...register(`rules.${index}.start`)}
                        />
                      </Field>
                      <Field className="w-auto">
                        <FieldLabel htmlFor={`end-${field.id}`}>{t('availability.to')}</FieldLabel>
                        <Input
                          id={`end-${field.id}`}
                          type="time"
                          step={1800}
                          {...register(`rules.${index}.end`)}
                        />
                      </Field>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() => remove(index)}
                        aria-label={t('availability.remove', { day: weekdayName(weekday) })}
                      >
                        {t('availability.removeShort')}
                      </Button>
                    </div>
                  ))}
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="self-start"
                    onClick={() => append({ weekday, start: '09:00', end: '17:00' })}
                    aria-label={t('availability.addFor', { day: weekdayName(weekday) })}
                  >
                    {t('availability.add')}
                  </Button>
                </fieldset>
              );
            })}
            {rulesError ? (
              <FieldError>
                {t(`availability.errors.${rulesError}`, {
                  defaultValue: t('availability.errors.range'),
                })}
              </FieldError>
            ) : null}
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" disabled={formState.isSubmitting} data-testid="availability-save">
              {t('availability.save')}
            </Button>
            {status === 'saved' ? (
              <output className="text-sm" data-testid="availability-saved">
                {t('availability.saved')}
              </output>
            ) : null}
            {status === 'failed' ? (
              <p className="text-sm text-destructive" role="alert">
                {t('availability.failed')}
              </p>
            ) : null}
          </div>
        </form>
      </CardContent>
    </Card>
  );
}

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

function ExceptionsCard({ mine }: { mine: Mine }) {
  const { t, i18n } = useTranslation('common');
  const add = useMutation(api.availability.addException);
  const remove = useMutation(api.availability.removeException);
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
        startsAt: localInputToUtc(values.from, mine.timeZone),
        endsAt: localInputToUtc(values.to, mine.timeZone),
      });
      reset({ kind: values.kind, from: '', to: '' });
    } catch {
      setFailed(true);
    }
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2>{t('availability.exceptions')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">
          {t('availability.exceptionsHint', { zone: mine.timeZone })}
        </p>
        {mine.exceptions.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('availability.noExceptions')}</p>
        ) : (
          <ul className="flex flex-col gap-2" data-testid="exceptions">
            {mine.exceptions.map((exception) => (
              <li
                key={exception._id}
                className="flex flex-wrap items-center justify-between gap-2 text-sm"
              >
                <span>
                  {t(`availability.kinds.${exception.kind}`)}:{' '}
                  {formatDateTime(exception.startsAt, mine.timeZone, i18n.language)} –{' '}
                  {formatDateTime(exception.endsAt, mine.timeZone, i18n.language)}
                </span>
                <Button
                  size="sm"
                  variant="outline"
                  onClick={() =>
                    void remove({ exceptionId: exception._id as Id<'availabilityExceptions'> })
                  }
                >
                  {t('availability.removeShort')}
                </Button>
              </li>
            ))}
          </ul>
        )}
        <form onSubmit={onSubmit} className="flex flex-col gap-3" noValidate>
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
          <Button type="submit" className="self-start" disabled={formState.isSubmitting}>
            {t('availability.addException')}
          </Button>
          {failed ? (
            <p className="text-sm text-destructive" role="alert">
              {t('availability.failed')}
            </p>
          ) : null}
        </form>
      </CardContent>
    </Card>
  );
}
