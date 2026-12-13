import { describe, expect, it } from 'vitest';
import { statusLabelKey, statusTone } from './status-tone';

describe('status tone map', () => {
  it('gives each lesson status one tone (spec §3.1)', () => {
    expect(statusTone('lesson', 'requested')).toBe('warning');
    expect(statusTone('lesson', 'confirmed')).toBe('brand');
    expect(statusTone('lesson', 'live')).toBe('live');
    expect(statusTone('lesson', 'completed')).toBe('success');
    for (const status of ['declined', 'expired', 'cancelled_by_student', 'cancelled_by_teacher']) {
      expect(statusTone('lesson', status)).toBe('muted');
    }
    for (const status of ['in_issue', 'no_show_student', 'no_show_teacher']) {
      expect(statusTone('lesson', status)).toBe('danger');
    }
  });

  it('covers recordings, payouts, applications and issues, and mutes unknown ones', () => {
    expect(statusTone('recording', 'ready')).toBe('success');
    expect(statusTone('recording', 'missed')).toBe('danger');
    expect(statusTone('payout', 'requested')).toBe('warning');
    expect(statusTone('payout', 'paid')).toBe('success');
    expect(statusTone('application', 'submitted')).toBe('warning');
    expect(statusTone('issue', 'resolved')).toBe('success');
    expect(statusTone('lesson', 'something_new')).toBe('muted');
  });

  it('points at the existing label keys', () => {
    expect(statusLabelKey('lesson', 'confirmed')).toBe('lessons.status.confirmed');
    expect(statusLabelKey('payout', 'paid')).toBe('earnings.status.paid');
    expect(statusLabelKey('recording', 'ready')).toBe('patterns.recordingStatus.ready');
  });
});
