import { describe, expect, it } from 'vitest';
import {
  addMonths,
  campaignApplies,
  canProposeTime,
  canStudentCancel,
  canTeacherCancel,
  commissionKeyFor,
  effectiveExpiry,
  lessonPriceFor,
  packageExpiresAt,
  packageLessonCents,
  pickCommissionRate,
  proposalExpiresAt,
  reminderTimes,
  requestExpiresAt,
  stripContactDetails,
  trialEligibility,
  type CampaignRates,
} from './booking';
import { HOUR_MS } from './availability';
import { DEFAULT_BOOKING_POLICY, DEFAULT_POLICY } from './policy';

const policy = DEFAULT_BOOKING_POLICY;
const DAY = 24 * HOUR_MS;
const now = Date.parse('2026-06-01T12:00:00Z');

describe('lessonPriceFor', () => {
  const prices = { lesson25: 1000, lesson50: 1800, trial25: 500 };
  it('reads the right field and returns undefined for what is not offered', () => {
    expect(lessonPriceFor(prices, 'single', 25)).toBe(1000);
    expect(lessonPriceFor(prices, 'single', 50)).toBe(1800);
    expect(lessonPriceFor(prices, 'trial', 25)).toBe(500);
    expect(lessonPriceFor(prices, 'trial', 50)).toBeUndefined();
    expect(lessonPriceFor(prices, 'single', 40)).toBeUndefined();
  });
});

describe('commissionKeyFor', () => {
  it('maps a booking to its commission rate', () => {
    expect(commissionKeyFor('trial')).toBe('trial');
    expect(commissionKeyFor('single')).toBe('single');
    expect(commissionKeyFor('package', 10)).toBe('pack10');
    expect(() => commissionKeyFor('package')).toThrow();
  });
});

describe('pickCommissionRate', () => {
  const campaign = (patch: Partial<CampaignRates> = {}): CampaignRates => ({
    _id: 'c1',
    startsAt: now - DAY,
    endsAt: now + DAY,
    active: true,
    eligibility: { studentRegisteredWithinDays: 30 },
    rates: { trial: 0, single: 1000, pack5: 900, pack10: 800, pack15: 700, pack20: 700 },
    ...patch,
  });
  const pick = (campaigns: CampaignRates[], studentAge = 5, teacherAge = 400) =>
    pickCommissionRate({
      teacherRegisteredAt: now - teacherAge * DAY,
      studentRegisteredAt: now - studentAge * DAY,
      key: 'single',
      now,
      campaigns,
      defaults: DEFAULT_POLICY.commissionBp,
    });

  it('uses the default rate without a campaign', () => {
    expect(pick([])).toEqual({ rateBp: 2100 });
  });

  it('uses a campaign rate when it is lower and records the campaign', () => {
    expect(pick([campaign()])).toEqual({ rateBp: 1000, campaignId: 'c1' });
  });

  it('picks the lowest of several campaigns', () => {
    const low = campaign({ _id: 'c2', rates: { ...campaign().rates, single: 500 } });
    expect(pick([campaign(), low])).toEqual({ rateBp: 500, campaignId: 'c2' });
  });

  it('ignores a campaign whose rate is not lower than the default', () => {
    const same = campaign({ rates: { ...campaign().rates, single: 2100 } });
    expect(pick([same])).toEqual({ rateBp: 2100 });
  });

  it('ignores inactive and out-of-date campaigns', () => {
    expect(pick([campaign({ active: false })])).toEqual({ rateBp: 2100 });
    expect(pick([campaign({ startsAt: now + 1 })])).toEqual({ rateBp: 2100 });
    expect(pick([campaign({ endsAt: now })])).toEqual({ rateBp: 2100 });
  });

  it('checks the student and teacher limits, and needs both when both are set', () => {
    expect(pick([campaign()], 45)).toEqual({ rateBp: 2100 });
    const teacherOnly = campaign({ eligibility: { teacherRegisteredWithinDays: 60 } });
    expect(pick([teacherOnly], 5, 10)).toEqual({ rateBp: 1000, campaignId: 'c1' });
    expect(pick([teacherOnly], 5, 90)).toEqual({ rateBp: 2100 });
    const both = campaign({
      eligibility: { teacherRegisteredWithinDays: 60, studentRegisteredWithinDays: 30 },
    });
    expect(pick([both], 5, 10)).toEqual({ rateBp: 1000, campaignId: 'c1' });
    expect(pick([both], 5, 90)).toEqual({ rateBp: 2100 });
    expect(pick([both], 45, 10)).toEqual({ rateBp: 2100 });
  });

  it('never applies a campaign without any limit', () => {
    expect(campaignApplies(campaign({ eligibility: {} }), now, now, now)).toBe(false);
  });

  it('applies on the last day of the limit and not after', () => {
    expect(pick([campaign()], 30)).toEqual({ rateBp: 1000, campaignId: 'c1' });
    expect(pick([campaign()], 30.01)).toEqual({ rateBp: 2100 });
  });
});

describe('request expiry', () => {
  it('is 48 hours, or the lesson start when that is sooner', () => {
    expect(requestExpiresAt(now, now + 10 * DAY, policy)).toBe(now + 48 * HOUR_MS);
    expect(requestExpiresAt(now, now + 5 * HOUR_MS, policy)).toBe(now + 5 * HOUR_MS);
    expect(proposalExpiresAt(now, now + 3 * HOUR_MS, policy)).toBe(now + 3 * HOUR_MS);
  });
});

describe('cancel and reschedule rules', () => {
  const lesson = (status: 'requested' | 'confirmed' | 'completed', hoursAway: number) => ({
    status,
    startsAt: now + hoursAway * HOUR_MS,
  });
  it('lets the student cancel a confirmed lesson more than 24 h before it starts', () => {
    expect(canStudentCancel(lesson('confirmed', 24.01), now, policy)).toBe(true);
    expect(canStudentCancel(lesson('confirmed', 24), now, policy)).toBe(false);
    expect(canStudentCancel(lesson('confirmed', 2), now, policy)).toBe(false);
  });
  it('lets the student withdraw a request at any time', () => {
    expect(canStudentCancel(lesson('requested', 1), now, policy)).toBe(true);
  });
  it('allows nothing for finished lessons', () => {
    expect(canStudentCancel(lesson('completed', 100), now, policy)).toBe(false);
    expect(canTeacherCancel(lesson('completed', 100), now)).toBe(false);
  });
  it('lets the teacher cancel a confirmed lesson any time before it starts', () => {
    expect(canTeacherCancel(lesson('confirmed', 0.1), now)).toBe(true);
    expect(canTeacherCancel(lesson('confirmed', -1), now)).toBe(false);
    expect(canTeacherCancel(lesson('requested', 5), now)).toBe(false);
  });
  it('allows a new time up to 24 h before the start, and for any request still ahead', () => {
    expect(canProposeTime(lesson('confirmed', 24), now, policy)).toBe(true);
    expect(canProposeTime(lesson('confirmed', 23.9), now, policy)).toBe(false);
    expect(canProposeTime(lesson('requested', 3), now, policy)).toBe(true);
    expect(canProposeTime(lesson('requested', -1), now, policy)).toBe(false);
  });
});

describe('trialEligibility', () => {
  it('allows three trials, one per teacher', () => {
    expect(trialEligibility([], 't1', policy)).toBe('ok');
    expect(trialEligibility(['t1'], 't1', policy)).toBe('trial_used_with_teacher');
    expect(trialEligibility(['t1', 't2'], 't3', policy)).toBe('ok');
    expect(trialEligibility(['t1', 't2', 't3'], 't4', policy)).toBe('trial_limit_reached');
    expect(trialEligibility(['t1', 't2', 't3'], 't1', policy)).toBe('trial_used_with_teacher');
  });
});

describe('packageLessonCents', () => {
  it('splits a package so the lessons add up to the price', () => {
    for (const total of [1, 999, 18_000, 17_999, 123_457]) {
      for (const size of [5, 10, 15, 20]) {
        let remaining = total;
        let paid = 0;
        for (let left = size; left >= 1; left--) {
          const cents = packageLessonCents(remaining, left);
          expect(cents).toBeGreaterThanOrEqual(0);
          paid += cents;
          remaining -= cents;
        }
        expect(paid).toBe(total);
        expect(remaining).toBe(0);
      }
    }
  });
  it('rejects an empty package', () => {
    expect(() => packageLessonCents(100, 0)).toThrow();
  });
});

describe('package dates', () => {
  it('adds calendar months and clamps the day', () => {
    expect(addMonths(Date.parse('2026-01-31T10:00:00Z'), 1)).toBe(
      Date.parse('2026-02-28T10:00:00Z'),
    );
    expect(addMonths(Date.parse('2026-08-31T10:00:00Z'), 6)).toBe(
      Date.parse('2027-02-28T10:00:00Z'),
    );
    expect(addMonths(Date.parse('2026-03-15T10:00:00Z'), 12)).toBe(
      Date.parse('2027-03-15T10:00:00Z'),
    );
    expect(packageExpiresAt(Date.parse('2026-06-01T00:00:00Z'), policy)).toBe(
      Date.parse('2026-12-01T00:00:00Z'),
    );
  });
  it('uses the extended date when there is one', () => {
    expect(effectiveExpiry({ expiresAt: 100 })).toBe(100);
    expect(effectiveExpiry({ expiresAt: 100, extendedUntil: 200 })).toBe(200);
  });
});

describe('reminderTimes', () => {
  it('lists the reminders still ahead, soonest first', () => {
    const startsAt = now + 30 * HOUR_MS;
    expect(reminderTimes(startsAt, policy, now)).toEqual([
      startsAt - 24 * HOUR_MS,
      startsAt - HOUR_MS,
      startsAt - 10 * 60_000,
    ]);
    expect(reminderTimes(now + 3 * HOUR_MS, policy, now)).toEqual([
      now + 2 * HOUR_MS,
      now + 3 * HOUR_MS - 10 * 60_000,
    ]);
    expect(reminderTimes(now + 30 * 60_000, policy, now)).toEqual([now + 20 * 60_000]);
    expect(reminderTimes(now + 5 * 60_000, policy, now)).toEqual([]);
  });
});

describe('stripContactDetails', () => {
  it('leaves an ordinary note alone', () => {
    const note = 'I want to prepare for a B2 exam in June. Mornings suit me best.';
    expect(stripContactDetails(note)).toEqual({ text: note, blocked: false });
  });
  it('removes e-mail addresses, links, phone numbers, handles and messenger mentions', () => {
    for (const note of [
      'write to me at ela.student@example.com please',
      'see https://example.org/me',
      'visit www.example.org/page',
      'call +90 555 123 45 67 after class',
      'my handle is @ela_student',
      'add me on WhatsApp, same number',
      'Skype: ela.student',
    ]) {
      const result = stripContactDetails(note);
      expect(result.blocked).toBe(true);
      expect(result.text).not.toMatch(/example|555|@ela|whatsapp|skype/i);
    }
  });
  it('keeps links to our own site and removes other links', () => {
    const own = 'see https://app.videdoo.example/teachers/abc for the profile';
    expect(stripContactDetails(own, { allowedHosts: ['app.videdoo.example'] })).toEqual({
      text: own,
      blocked: false,
    });
    const other = stripContactDetails('see https://evil.example/x', {
      allowedHosts: ['app.videdoo.example'],
    });
    expect(other.blocked).toBe(true);
    expect(other.text).not.toContain('evil');
  });
  it('keeps the harmless words around what it removes', () => {
    expect(stripContactDetails('Hello, mail me at a@b.co about grammar').text).toContain('Hello');
    expect(stripContactDetails('Hello, mail me at a@b.co about grammar').text).toContain('grammar');
  });
});
