import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { DEFAULT_BOOKING_POLICY, trialEligibility } from '@videdoo/shared';
import { useMoney } from './use-money';

/**
 * Whether the signed-in student can still book a trial with a teacher: one trial per teacher and a
 * limit in all (decision 22), the same rule `lessons.book` applies. Everyone else (signed out,
 * a teacher with no lessons) can, until the server says otherwise.
 */
export function useTrialGate() {
  const money = useMoney();
  const used = useQuery(api.lessons.myTrialTeachers, money.signedIn ? {} : 'skip');
  const policy = money.policy?.booking ?? DEFAULT_BOOKING_POLICY;
  const canTrial = (teacherId: string) =>
    used === undefined || trialEligibility(used, teacherId, policy) === 'ok';
  /** The teacher as the person should see it: without a trial they cannot book. */
  const adjust = <T extends { userId: string; offersTrial: boolean }>(teacher: T): T =>
    teacher.offersTrial && !canTrial(teacher.userId) ? { ...teacher, offersTrial: false } : teacher;
  return { canTrial, adjust };
}
