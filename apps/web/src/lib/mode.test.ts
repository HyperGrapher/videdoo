import { describe, expect, it } from 'vitest';
import { browseModeFor, homePathFor, modeChange, modeRows } from './mode';

const ids = (rows: { id: string }[]) => rows.map((row) => row.id);

describe('/home redirect', () => {
  it('sends teachers who last taught to /teach', () => {
    expect(homePathFor(['student', 'teacher'], 'teacher')).toBe('/teach');
  });

  it('sends everyone else to /app', () => {
    expect(homePathFor(['student', 'teacher'], 'student')).toBe('/app');
    expect(homePathFor(['student', 'teacher'], null)).toBe('/app');
    // A stale "teacher" on a shared device does not open teaching for a student.
    expect(homePathFor(['student'], 'teacher')).toBe('/app');
    expect(homePathFor(['student', 'admin'], 'teacher')).toBe('/app');
  });

  it('search and profiles use the same rule for their shell', () => {
    expect(browseModeFor(['student', 'teacher'], 'teacher')).toBe('teacher');
    expect(browseModeFor(['student'], 'teacher')).toBe('student');
  });
});

describe('mode change toast', () => {
  it('stays quiet on the first visit and when the mode did not change', () => {
    expect(modeChange(null, 'teacher', null)).toBeNull();
    expect(modeChange('student', 'student', 'student')).toBeNull();
  });

  it('says "You\'re in…" after the switch and "Switched to…" after a link', () => {
    expect(modeChange('student', 'teacher', 'teacher')).toBe('entered');
    expect(modeChange('student', 'teacher', null)).toBe('switched');
    expect(modeChange('teacher', 'student', 'teacher')).toBe('switched');
  });
});

describe('account menu mode rows', () => {
  it('teacher: the switch to the other mode', () => {
    expect(ids(modeRows('student', ['student', 'teacher'], null))).toEqual(['switch-teaching']);
    expect(ids(modeRows('teacher', ['student', 'teacher'], 'approved'))).toEqual([
      'switch-learning',
    ]);
  });

  it('student: become a teacher, or the application while it is in review', () => {
    expect(ids(modeRows('student', ['student'], null))).toEqual(['become-teacher']);
    expect(ids(modeRows('student', ['student'], 'draft'))).toEqual(['become-teacher']);
    expect(ids(modeRows('student', ['student'], 'rejected'))).toEqual(['become-teacher']);
    const review = modeRows('student', ['student'], 'submitted');
    expect(ids(review)).toEqual(['application']);
    expect(review[0]?.href).toBe('/teach/apply');
  });

  it('admin: an Admin row outside admin mode, the switches inside it', () => {
    expect(ids(modeRows('student', ['student', 'teacher', 'admin'], null))).toEqual([
      'switch-teaching',
      'admin',
    ]);
    expect(ids(modeRows('admin', ['student', 'teacher', 'admin'], null))).toEqual([
      'switch-teaching',
      'switch-learning',
    ]);
    expect(ids(modeRows('admin', ['student', 'admin'], null))).toEqual([
      'switch-learning',
      'become-teacher',
    ]);
  });
});
