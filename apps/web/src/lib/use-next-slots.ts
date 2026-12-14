import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { useState } from 'react';
import { DAY_MS } from '@videdoo/shared';

/**
 * A teacher's next free start times (the existing public `availability.freeSlots`), for the
 * chips on a search card. The window starts at a rounded time so the query does not change on
 * every render.
 */
export function useNextSlots(teacherId: Id<'users'>, durationMin: number, days = 7, limit = 3) {
  const [from] = useState(() => Math.floor(Date.now() / 300_000) * 300_000);
  const result = useQuery(api.availability.freeSlots, {
    teacherId,
    durationMin,
    fromMs: from,
    toMs: from + days * DAY_MS,
  });
  return {
    loading: result === undefined,
    slots: result?.slots.slice(0, limit) ?? [],
  };
}
