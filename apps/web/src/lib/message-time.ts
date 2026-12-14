/** Messages within this many ms of the previous one from the same sender form one group. */
export const GROUP_GAP_MS = 5 * 60 * 1000;

/** The calendar day of a UTC time in a time zone, as `YYYY-MM-DD`. */
export function dayKey(utcMs: number, timeZone: string): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(utcMs);
}

/** Whole days from `then` to `now` by calendar day in the time zone (0 = same day). */
export function daysBetween(then: number, now: number, timeZone: string): number {
  const a = Date.parse(`${dayKey(then, timeZone)}T00:00:00Z`);
  const b = Date.parse(`${dayKey(now, timeZone)}T00:00:00Z`);
  return Math.round((b - a) / 86_400_000);
}

export interface ThreadMessage {
  _id: string;
  mine: boolean;
  createdAt: number;
}

export type ThreadItem<T extends ThreadMessage> =
  | { type: 'day'; key: string; at: number }
  | {
      type: 'message';
      message: T;
      /** First of a run from one sender: a little more space above it. */
      first: boolean;
      /** Last of the run: its time shows under the bubble. */
      last: boolean;
    };

/**
 * The thread as a flat list: a day separator before each new day, and messages marked as the
 * first or last of a group (same sender, at most 5 minutes apart, same day).
 */
export function threadItems<T extends ThreadMessage>(
  messages: T[],
  timeZone: string,
): ThreadItem<T>[] {
  const items: ThreadItem<T>[] = [];
  let previous: T | undefined;
  let previousDay = '';
  messages.forEach((message, index) => {
    const day = dayKey(message.createdAt, timeZone);
    if (day !== previousDay) {
      items.push({ type: 'day', key: day, at: message.createdAt });
      previous = undefined;
      previousDay = day;
    }
    const next = messages[index + 1];
    const joinsPrevious =
      previous !== undefined &&
      previous.mine === message.mine &&
      message.createdAt - previous.createdAt <= GROUP_GAP_MS;
    const joinsNext =
      next !== undefined &&
      next.mine === message.mine &&
      next.createdAt - message.createdAt <= GROUP_GAP_MS &&
      dayKey(next.createdAt, timeZone) === day;
    items.push({ type: 'message', message, first: !joinsPrevious, last: !joinsNext });
    previous = message;
  });
  return items;
}

/** What a day separator or a list row says about when: today, yesterday, a weekday or a date. */
export type WhenLabel =
  { kind: 'today' } | { kind: 'yesterday' } | { kind: 'weekday' } | { kind: 'date' };

export function whenKind(then: number, now: number, timeZone: string): WhenLabel['kind'] {
  const days = daysBetween(then, now, timeZone);
  if (days <= 0) return 'today';
  if (days === 1) return 'yesterday';
  if (days < 7) return 'weekday';
  return 'date';
}
