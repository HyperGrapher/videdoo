import { cn } from '@videdoo/ui/lib/utils';
import { m, snappy } from '@videdoo/ui/motion';

export interface GridRule {
  weekday: number;
  startMinute: number;
  endMinute: number;
}

const ROW_PX = 20; // one half hour
const LABEL_COLUMN = '3rem';
/** Monday first, as the day fieldsets beside the grid. */
export const WEEK_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

const clock = (minutes: number) =>
  `${String(Math.floor(minutes / 60) % 24).padStart(2, '0')}:${String(minutes % 60).padStart(2, '0')}`;

/**
 * The weekly hours as a week (spec §9.4): a column per day, half-hour rows from 06:00 (earlier
 * when an hour starts before) to midnight, each range a brand-soft block. It only draws what the
 * form beside it holds, so it follows every edit; the inputs are the accessible way to change it.
 */
export function WeekGrid({
  rules,
  dayName,
  todayWeekday,
}: {
  rules: GridRule[];
  dayName: (weekday: number, style: 'short' | 'long') => string;
  todayWeekday: number;
}) {
  const valid = rules.filter(
    (r) =>
      Number.isFinite(r.startMinute) && Number.isFinite(r.endMinute) && r.endMinute > r.startMinute,
  );
  const first = Math.min(360, ...valid.map((r) => Math.floor(r.startMinute / 60) * 60));
  const rows = (1440 - first) / 30;
  const hours = Array.from({ length: (1440 - first) / 60 }, (_, i) => first + i * 60);
  const columns = `${LABEL_COLUMN} repeat(7, minmax(4rem, 1fr))`;

  return (
    <div
      aria-hidden="true"
      data-testid="week-grid"
      className="max-h-[44rem] overflow-auto rounded-lg border bg-card"
    >
      <div className="min-w-[36rem]">
        <div
          className="sticky top-0 z-10 grid border-b bg-card"
          style={{ gridTemplateColumns: columns }}
        >
          <span />
          {WEEK_ORDER.map((weekday) => (
            <span
              key={weekday}
              className={cn(
                'py-2 text-center text-caption font-medium text-muted-foreground',
                weekday === todayWeekday && 'text-brand-emphasis',
              )}
            >
              {dayName(weekday, 'short')}
            </span>
          ))}
        </div>
        <div className="grid" style={{ gridTemplateColumns: columns }}>
          <div className="relative" style={{ height: rows * ROW_PX }}>
            {hours.map((minute, index) => (
              <span
                key={minute}
                className="absolute right-2 -translate-y-1/2 text-caption text-muted-foreground tabular-nums"
                style={{ top: index * 2 * ROW_PX, display: index === 0 ? 'none' : undefined }}
              >
                {clock(minute)}
              </span>
            ))}
          </div>
          {WEEK_ORDER.map((weekday) => (
            <div
              key={weekday}
              className={cn(
                'relative border-l bg-[linear-gradient(to_bottom,var(--border)_1px,transparent_1px)] bg-[length:100%_40px]',
                weekday === todayWeekday && 'bg-brand-soft/20',
              )}
              style={{ height: rows * ROW_PX }}
            >
              {valid
                .filter((r) => r.weekday === weekday)
                .map((r, index) => (
                  <m.div
                    key={`${r.startMinute}-${index}`}
                    initial={{ opacity: 0, top: ((r.startMinute - first) / 30) * ROW_PX }}
                    animate={{
                      opacity: 1,
                      top: ((r.startMinute - first) / 30) * ROW_PX,
                      height: ((r.endMinute - r.startMinute) / 30) * ROW_PX,
                    }}
                    transition={snappy}
                    className="absolute inset-x-1 overflow-hidden rounded-md border-l-4 border-brand-emphasis bg-brand-soft px-1.5 py-0.5 text-caption leading-tight font-medium text-brand-soft-foreground"
                  >
                    {clock(r.startMinute)}–{clock(r.endMinute)}
                  </m.div>
                ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
