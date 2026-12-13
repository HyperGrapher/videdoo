import type { ApplicationStatus, Role } from '@videdoo/shared';

/**
 * Learning and teaching modes (design spec §7). The mode comes from the route: /app is learning,
 * /teach is teaching, /admin is admin. Only the last of learning/teaching is remembered, per device.
 */
export type Mode = 'student' | 'teacher' | 'admin';
export type RememberedMode = 'student' | 'teacher';

export const LAST_MODE_KEY = 'videdoo.lastMode';
/** Set just before the switch pill navigates, so the new mode says "You're in…" rather than "Switched to…". */
export const SWITCH_INTENT_KEY = 'videdoo.switchIntent';
/** The one-time "You're approved" toast has been shown on this device. */
export const APPROVED_SHOWN_KEY = 'videdoo.approvedToastShown';

export const modeHome: Record<Mode, string> = {
  student: '/app',
  teacher: '/teach',
  admin: '/admin',
};

function storage(kind: 'local' | 'session'): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return kind === 'local' ? window.localStorage : window.sessionStorage;
  } catch {
    return null;
  }
}

export function isRememberedMode(value: unknown): value is RememberedMode {
  return value === 'student' || value === 'teacher';
}

export function readLastMode(): RememberedMode | null {
  const value = storage('local')?.getItem(LAST_MODE_KEY);
  return isRememberedMode(value) ? value : null;
}

export function writeLastMode(mode: RememberedMode): void {
  try {
    storage('local')?.setItem(LAST_MODE_KEY, mode);
  } catch {
    // Storage full or blocked: the mode is only a convenience.
  }
}

/** Marks that the next mode change comes from the switch pill or menu row (read once). */
export function markSwitchIntent(to: RememberedMode): void {
  try {
    storage('session')?.setItem(SWITCH_INTENT_KEY, to);
  } catch {
    // ignore
  }
}

export function peekSwitchIntent(): RememberedMode | null {
  const value = storage('session')?.getItem(SWITCH_INTENT_KEY);
  return isRememberedMode(value) ? value : null;
}

export function takeSwitchIntent(): RememberedMode | null {
  const store = storage('session');
  const value = store?.getItem(SWITCH_INTENT_KEY);
  store?.removeItem(SWITCH_INTENT_KEY);
  return isRememberedMode(value) ? value : null;
}

/** Where /home sends someone: teaching only for teachers who last used it, else learning. */
export function homePathFor(roles: readonly Role[], lastMode: RememberedMode | null): string {
  return roles.includes('teacher') && lastMode === 'teacher' ? '/teach' : '/app';
}

/** The mode whose shell /teachers and /teachers/:id use for a signed-in person. */
export function browseModeFor(
  roles: readonly Role[],
  lastMode: RememberedMode | null,
): RememberedMode {
  return roles.includes('teacher') && lastMode === 'teacher' ? 'teacher' : 'student';
}

/**
 * What a page render means for the mode: `null` when nothing changed (or nothing was remembered
 * yet), else which toast to show. `entered` follows the switch pill, `switched` a link from the
 * other mode (a notification, a message, an e-mail).
 */
export function modeChange(
  previous: RememberedMode | null,
  current: RememberedMode,
  intent: RememberedMode | null,
): 'entered' | 'switched' | null {
  if (previous === null || previous === current) return null;
  return intent === current ? 'entered' : 'switched';
}

export type ModeRowId =
  'switch-teaching' | 'switch-learning' | 'become-teacher' | 'application' | 'admin';

export interface ModeRow {
  id: ModeRowId;
  href: string;
  /** i18n keys in `common`. */
  labelKey: string;
  descriptionKey?: string;
  /** For switch rows: the mode it leads to. */
  to?: RememberedMode;
}

/**
 * The account menu's mode rows (spec §6.2 item 2) and the phone Menu card: switch for teachers,
 * "Become a teacher" or the application in review for everyone else, and Admin for admins.
 */
export function modeRows(
  mode: Mode,
  roles: readonly Role[],
  applicationStatus: ApplicationStatus | null | undefined,
): ModeRow[] {
  const rows: ModeRow[] = [];
  if (roles.includes('teacher')) {
    if (mode !== 'teacher') {
      rows.push({
        id: 'switch-teaching',
        href: '/teach',
        labelKey: 'mode.switchToTeaching',
        descriptionKey: 'mode.teachingDescription',
        to: 'teacher',
      });
    }
    if (mode !== 'student') {
      rows.push({
        id: 'switch-learning',
        href: '/app',
        labelKey: 'mode.switchToLearning',
        descriptionKey: 'mode.learningDescription',
        to: 'student',
      });
    }
  } else if (applicationStatus === 'submitted') {
    rows.push({ id: 'application', href: '/teach/apply', labelKey: 'mode.applicationInReview' });
  } else {
    rows.push({
      id: 'become-teacher',
      href: '/become-a-teacher',
      labelKey: 'mode.becomeTeacher',
      descriptionKey: 'mode.becomeTeacherDescription',
    });
  }
  if (roles.includes('admin') && mode !== 'admin') {
    rows.push({ id: 'admin', href: '/admin', labelKey: 'mode.admin' });
  }
  if (roles.includes('admin') && mode === 'admin' && !roles.includes('teacher')) {
    rows.unshift({
      id: 'switch-learning',
      href: '/app',
      labelKey: 'mode.switchToLearning',
      descriptionKey: 'mode.learningDescription',
      to: 'student',
    });
  }
  return rows;
}
