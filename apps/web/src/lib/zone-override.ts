import { createContext, useContext } from 'react';

/**
 * The time zone the signed-in pages show times in, when it is not the account's: in teaching mode
 * it is the zone of the teacher's profile (the one their calendar hours are in), so the header,
 * the home page, the lessons and the calendar all agree.
 */
export const ZoneOverrideContext = createContext<string | null>(null);

export function useZoneOverride(): string | null {
  return useContext(ZoneOverrideContext);
}
