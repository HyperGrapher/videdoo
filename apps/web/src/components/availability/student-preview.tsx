import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { localParts } from '@videdoo/shared';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { cn } from '@videdoo/ui/lib/utils';
import { SectionCard } from '@videdoo/ui/patterns';
import { OptionSelect } from '~/components/option-select';
import {
  hoursInWindow,
  splitByDay,
  type HoursException,
  type WeeklyRule,
} from '~/lib/hours-in-zone';
import { formatZone } from '~/lib/use-viewer-zone';
import { addDays, startOfDay } from '~/lib/zoned-days';

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * "How students see it" (spec §9.4): the next seven days of saved hours in a time zone you pick,
 * so you can check what a student in Istanbul or New York is offered. Notice, breaks and lessons
 * already booked are applied by the booking page, not here.
 */
export function StudentPreview({
  rules,
  exceptions,
  teacherZone,
  zones,
  initialZone,
}: {
  rules: WeeklyRule[];
  exceptions: HoursException[];
  teacherZone: string;
  zones: { value: string; label: string }[];
  initialZone: string;
}) {
  const { t, i18n } = useTranslation('common');
  const [zone, setZone] = useState(initialZone);
  const [now] = useState(() => Date.now());

  const days = useMemo(() => {
    const first = startOfDay(now, zone);
    const end = addDays(first, 7, zone);
    const open = hoursInWindow(rules, exceptions, teacherZone, first, end);
    const weekday = new Intl.DateTimeFormat(i18n.language, { weekday: 'short', timeZone: zone });
    const date = new Intl.DateTimeFormat(i18n.language, {
      day: 'numeric',
      month: 'short',
      timeZone: zone,
    });
    return splitByDay(open, zone, first, 7).map((day) => ({
      key: day.dayStart,
      weekday: weekday.format(day.dayStart),
      date: date.format(day.dayStart),
      today: localParts(day.dayStart, zone).day === localParts(now, zone).day,
      ranges: day.ranges,
    }));
  }, [rules, exceptions, teacherZone, zone, now, i18n.language]);

  return (
    <SectionCard title={t('availability.previewTitle')} description={t('availability.previewBody')}>
      <Field>
        <FieldLabel htmlFor="preview-zone">{t('availability.previewZone')}</FieldLabel>
        <OptionSelect id="preview-zone" value={zone} options={zones} onChange={setZone} />
      </Field>
      <p className="text-caption text-muted-foreground">
        {t('availability.previewShown', { zone: formatZone(zone, i18n.language) })}
      </p>
      <ol className="flex flex-col divide-y rounded-lg border" data-testid="student-preview">
        {days.map((day) => (
          <li
            key={day.key}
            className={cn(
              'flex items-start gap-3 px-3 py-2 text-sm',
              day.today && 'bg-brand-soft/30',
            )}
          >
            <span className="w-20 shrink-0 font-medium">
              {day.weekday}
              <span className="block text-caption font-normal text-muted-foreground">
                {day.date}
              </span>
            </span>
            {day.ranges.length === 0 ? (
              <span className="text-muted-foreground">{t('availability.previewNone')}</span>
            ) : (
              <span className="flex flex-wrap gap-1.5">
                {day.ranges.map((range) => (
                  <span
                    key={range.startMinute}
                    className="rounded-md bg-brand-soft px-2 py-0.5 text-caption font-medium text-brand-soft-foreground tabular-nums"
                  >
                    {clock(range.startMinute)}–{clock(range.endMinute)}
                  </span>
                ))}
              </span>
            )}
          </li>
        ))}
      </ol>
    </SectionCard>
  );
}
