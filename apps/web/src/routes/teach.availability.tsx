import { zodResolver } from '@hookform/resolvers/zod';
import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { CalendarPlusIcon } from 'lucide-react';
import { useEffect, useMemo, useState } from 'react';
import { Controller, useFieldArray, useForm, useWatch } from 'react-hook-form';
import { useTranslation } from 'react-i18next';
import { z } from 'zod';
import { formatDateTime, isValidTimeZone, localParts, validateRules } from '@videdoo/shared';
import { Button } from '@videdoo/ui/components/ui/button';
import {
  Field,
  FieldDescription,
  FieldError,
  FieldGroup,
  FieldLabel,
} from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { Switch } from '@videdoo/ui/components/ui/switch';
import { toast } from '@videdoo/ui/components/ui/toast';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import { EmptyState, Loadable, PageHeader, SectionCard, SkeletonCard } from '@videdoo/ui/patterns';
import { ExceptionDialog } from '~/components/availability/exception-dialog';
import { StudentPreview } from '~/components/availability/student-preview';
import { WEEK_ORDER, WeekGrid } from '~/components/availability/week-grid';
import { OptionSelect } from '~/components/option-select';
import { UnsavedBar } from '~/components/unsaved-bar';
import { errorCode, errorData } from '~/lib/errors';
import { formatZone, useViewerZone } from '~/lib/use-viewer-zone';

export const Route = createFileRoute('/teach/availability')({
  component: Availability,
  staticData: { layout: 'wide' },
});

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

/** The zones to choose from, with the current one first if the runtime does not list it. */
function useZoneOptions(current: string) {
  return useMemo(() => {
    const all = Intl.supportedValuesOf('timeZone');
    const list = all.includes(current) ? all : [current, ...all];
    return list.map((value) => ({ value, label: value.replaceAll('_', ' ') }));
  }, [current]);
}

/**
 * Calendar (design spec §9.4): the settings in a strip, the weekly hours drawn as a week beside
 * the form that edits them, days off and extra hours with an Add dialog, and a preview of what a
 * student in another time zone is offered. Saving works as before: one form, one mutation.
 */
function Availability() {
  const { t, i18n } = useTranslation('common');
  const mine = useQuery(api.availability.getMine);
  return (
    <div className="flex flex-col gap-4 pb-24">
      <PageHeader
        title={t('availability.title')}
        subtitle={
          mine
            ? t('availability.subtitle', { zone: formatZone(mine.timeZone, i18n.language) })
            : t('availability.subtitleLoading')
        }
      />
      <Loadable
        loading={mine === undefined}
        skeleton={
          <div className="flex flex-col gap-4">
            <SkeletonCard rows={2} />
            <SkeletonCard rows={6} />
          </div>
        }
        className="flex flex-col gap-4"
      >
        {mine ? <Calendar mine={mine} /> : null}
      </Loadable>
    </div>
  );
}

function Calendar({ mine }: { mine: Mine }) {
  const zones = useZoneOptions(mine.timeZone);
  const viewerZone = useViewerZone();
  return (
    <>
      <ScheduleForm mine={mine} zones={zones} />
      <div className="grid items-start gap-4 lg:grid-cols-2">
        <ExceptionsCard mine={mine} />
        <StudentPreview
          rules={mine.rules}
          exceptions={mine.exceptions}
          teacherZone={mine.timeZone}
          zones={zones}
          initialZone={viewerZone}
        />
      </div>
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

function ScheduleForm({ mine, zones }: { mine: Mine; zones: { value: string; label: string }[] }) {
  const { t, i18n } = useTranslation('common');
  const save = useMutation(api.availability.save);
  const [status, setStatus] = useState<'idle' | 'saved' | 'failed'>('idle');
  const [failure, setFailure] = useState<string | undefined>();
  const [now] = useState(() => Date.now());

  const { control, handleSubmit, register, reset, formState } = useForm<ScheduleForm>({
    resolver: zodResolver(scheduleSchema),
    defaultValues: initialValues(mine),
  });
  const { fields, append, remove } = useFieldArray({ control, name: 'rules' });
  const rules = useWatch({ control, name: 'rules' });
  const zone = useWatch({ control, name: 'timeZone' });
  const saved = JSON.stringify([
    mine.rules,
    mine.timeZone,
    mine.minNoticeMinutes,
    mine.bufferMinutes,
    mine.instantBooking,
  ]);
  useEffect(() => reset(initialValues(mine)), [saved]); // eslint-disable-line react-hooks/exhaustive-deps

  const dayName = useMemo(() => {
    const long = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', timeZone: 'UTC' });
    const short = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: 'UTC' });
    // 7 June 2026 is a Sunday.
    return (weekday: number, style: 'short' | 'long' = 'long') =>
      (style === 'long' ? long : short).format(Date.UTC(2026, 5, 7 + weekday));
  }, [i18n.language]);
  const minutesLabel = (value: number) =>
    value >= 60 && value % 60 === 0
      ? t('availability.hours', { count: value / 60 })
      : t('availability.minutes', { count: value });

  const onSubmit = handleSubmit(async (values) => {
    setStatus('idle');
    setFailure(undefined);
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
      toast({ title: t('availability.saved') });
    } catch (error) {
      // Say what the server refused (the hours overlap, the notice is out of range, ...).
      const code = errorCode(error);
      const detail = errorData(error).detail;
      setFailure(
        code === 'INVALID_RULES' && typeof detail === 'string'
          ? t(`availability.errors.${detail}`, { defaultValue: t('availability.errors.range') })
          : code
            ? t(`availability.saveErrors.${code}`, { defaultValue: t('availability.failed') })
            : t('availability.failed'),
      );
      setStatus('failed');
    }
  });

  const rulesError = formState.errors.rules?.message ?? formState.errors.rules?.root?.message;
  const rulesErrorText = rulesError
    ? t(`availability.errors.${rulesError}`, { defaultValue: t('availability.errors.range') })
    : undefined;
  const gridRules = (rules ?? []).map((r) => ({
    weekday: r.weekday,
    startMinute: /^\d{2}:\d{2}$/.test(r.start) ? toMinutes(r.start) : Number.NaN,
    endMinute: /^\d{2}:\d{2}$/.test(r.end) ? toMinutes(r.end, true) : Number.NaN,
  }));
  const todayParts = localParts(now, isValidTimeZone(zone) ? zone : mine.timeZone);
  const todayWeekday = new Date(
    Date.UTC(todayParts.year, todayParts.month - 1, todayParts.day),
  ).getUTCDay();

  return (
    <form
      onSubmit={onSubmit}
      className="flex flex-col gap-4"
      noValidate
      data-testid="availability-form"
    >
      <SectionCard title={t('availability.settings')} description={t('availability.timeZoneHint')}>
        <FieldGroup className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Controller
            control={control}
            name="instantBooking"
            render={({ field }) => (
              <Field>
                <div className="flex items-center justify-between gap-3">
                  <FieldLabel htmlFor="av-instant">{t('availability.instant')}</FieldLabel>
                  <Switch
                    id="av-instant"
                    checked={field.value}
                    onCheckedChange={(checked) => field.onChange(checked === true)}
                  />
                </div>
                <FieldDescription>{t('availability.instantHint')}</FieldDescription>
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
                <FieldDescription>
                  {t('availability.zoneLine', { zone: formatZone(field.value, i18n.language) })}
                </FieldDescription>
              </Field>
            )}
          />
        </FieldGroup>
      </SectionCard>

      <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_340px]">
        <SectionCard
          className="overflow-visible lg:sticky lg:top-[84px]"
          title={t('availability.weekly')}
          description={t('availability.gridHint', { zone: formatZone(zone, i18n.language) })}
          action={
            status === 'saved' && !formState.isDirty ? (
              <output
                className="text-sm text-success-soft-foreground"
                data-testid="availability-saved"
              >
                {t('availability.saved')}
              </output>
            ) : null
          }
        >
          {gridRules.length === 0 ? (
            <p className="text-sm text-muted-foreground" data-testid="week-grid-empty">
              {t('availability.gridEmpty')}
            </p>
          ) : null}
          <WeekGrid rules={gridRules} dayName={dayName} todayWeekday={todayWeekday} />
        </SectionCard>

        <SectionCard
          title={t('availability.panelTitle')}
          description={t('availability.weeklyHint')}
        >
          <Stagger className="flex flex-col gap-3">
            {WEEK_ORDER.map((weekday) => {
              const rows = fields
                .map((field, index) => ({ field, index }))
                .filter(({ index }) => rules?.[index]?.weekday === weekday);
              return (
                <StaggerItem key={weekday}>
                  <fieldset
                    className="flex flex-col gap-2 rounded-lg border p-3"
                    data-testid={`day-${weekday}`}
                  >
                    <legend className="px-1 text-sm font-medium">{dayName(weekday)}</legend>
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
                          <FieldLabel htmlFor={`end-${field.id}`}>
                            {t('availability.to')}
                          </FieldLabel>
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
                          aria-label={t('availability.remove', { day: dayName(weekday) })}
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
                      aria-label={t('availability.addFor', { day: dayName(weekday) })}
                    >
                      {t('availability.add')}
                    </Button>
                  </fieldset>
                </StaggerItem>
              );
            })}
          </Stagger>
          {rulesErrorText ? <FieldError>{rulesErrorText}</FieldError> : null}
        </SectionCard>
      </div>

      <UnsavedBar
        dirty={formState.isDirty}
        saving={formState.isSubmitting}
        failed={status === 'failed'}
        error={failure ?? rulesErrorText}
        onDiscard={() => {
          setStatus('idle');
          setFailure(undefined);
          reset(initialValues(mine));
        }}
        saveLabel={t('availability.save')}
        saveTestId="availability-save"
      />
    </form>
  );
}

function ExceptionsCard({ mine }: { mine: Mine }) {
  const { t, i18n } = useTranslation('common');
  const remove = useMutation(api.availability.removeException);
  const [open, setOpen] = useState(false);
  return (
    <SectionCard
      title={t('availability.exceptions')}
      description={t('availability.exceptionsHint', { zone: mine.timeZone })}
      action={
        <Button type="button" variant="outline" size="sm" onClick={() => setOpen(true)}>
          <CalendarPlusIcon aria-hidden />
          {t('availability.addExceptionOpen')}
        </Button>
      }
    >
      {mine.exceptions.length === 0 ? (
        <EmptyState
          icon={CalendarPlusIcon}
          title={t('availability.noExceptions')}
          body={t('availability.noExceptionsBody')}
        />
      ) : (
        <ul className="flex flex-col divide-y rounded-lg border" data-testid="exceptions">
          {mine.exceptions.map((exception) => (
            <li
              key={exception._id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2 text-sm"
            >
              <span>
                <span className="font-medium">{t(`availability.kinds.${exception.kind}`)}</span>
                {': '}
                {formatDateTime(exception.startsAt, mine.timeZone, i18n.language)} –{' '}
                {formatDateTime(exception.endsAt, mine.timeZone, i18n.language)}
              </span>
              <Button
                size="sm"
                variant="ghost"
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
      <ExceptionDialog open={open} onOpenChange={setOpen} timeZone={mine.timeZone} />
    </SectionCard>
  );
}
