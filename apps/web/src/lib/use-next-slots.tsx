import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { createContext, useContext, useState } from 'react';
import { DAY_MS } from '@videdoo/shared';

const WINDOW_DAYS = 7;
const PER_TEACHER = 3;
/** The window starts at a rounded time so the queries do not change on every render. */
const roundedNow = () => Math.floor(Date.now() / 300_000) * 300_000;

/** What a list provides to its cards: the free times of every card, read once. */
const NextSlotsContext = createContext<{
  loading: boolean;
  slots: Record<string, number[]>;
} | null>(null);

const keyOf = (teacherId: string, durationMin: number) => `${teacherId}:${durationMin}`;

/**
 * Wraps a list of teacher cards: one `availability.nextSlots` subscription for all of them, in
 * place of one `freeSlots` per card. `requests` is each card's teacher and booking length.
 */
export function NextSlotsProvider({
  requests,
  children,
}: {
  requests: { teacherId: Id<'users'>; durationMin: number }[];
  children: React.ReactNode;
}) {
  const [from] = useState(roundedNow);
  const result = useQuery(
    api.availability.nextSlots,
    requests.length === 0
      ? 'skip'
      : {
          requests,
          fromMs: from,
          toMs: from + WINDOW_DAYS * DAY_MS,
          limit: PER_TEACHER,
        },
  );
  return (
    <NextSlotsContext.Provider
      value={{ loading: result === undefined && requests.length > 0, slots: result?.slots ?? {} }}
    >
      {children}
    </NextSlotsContext.Provider>
  );
}

/**
 * A teacher's next free start times, for the chips on a search card. Inside a
 * `NextSlotsProvider` it reads the list's single query; on its own it asks for just this teacher.
 */
export function useNextSlots(
  teacherId: Id<'users'>,
  durationMin: number,
  days = WINDOW_DAYS,
  limit = PER_TEACHER,
) {
  const shared = useContext(NextSlotsContext);
  const [from] = useState(roundedNow);
  const result = useQuery(
    api.availability.freeSlots,
    shared ? 'skip' : { teacherId, durationMin, fromMs: from, toMs: from + days * DAY_MS },
  );
  if (shared) {
    return { loading: shared.loading, slots: shared.slots[keyOf(teacherId, durationMin)] ?? [] };
  }
  return {
    loading: result === undefined,
    slots: result?.slots.slice(0, limit) ?? [],
  };
}
