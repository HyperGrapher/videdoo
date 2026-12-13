/**
 * One colour per status, app-wide (spec §3.1): `StatusBadge` and anything else that colours a
 * status reads it from here.
 */
export type Tone = 'brand' | 'success' | 'warning' | 'info' | 'danger' | 'muted' | 'live';

export type StatusKind = 'lesson' | 'recording' | 'payout' | 'application' | 'issue';

const lessonTones: Record<string, Tone> = {
  requested: 'warning',
  confirmed: 'brand',
  live: 'live',
  awaiting_confirmation: 'info',
  completed: 'success',
  resolved: 'success',
  declined: 'muted',
  expired: 'muted',
  cancelled_by_student: 'muted',
  cancelled_by_teacher: 'muted',
  no_show_student: 'danger',
  no_show_teacher: 'danger',
  in_issue: 'danger',
};

const tones: Record<StatusKind, Record<string, Tone>> = {
  lesson: lessonTones,
  recording: {
    pending: 'warning',
    uploading: 'info',
    ready: 'success',
    missed: 'danger',
    deleted: 'muted',
  },
  payout: { requested: 'warning', paid: 'success', rejected: 'danger' },
  application: { draft: 'muted', submitted: 'warning', approved: 'success', rejected: 'danger' },
  issue: { open: 'danger', countered: 'warning', escalated: 'danger', resolved: 'success' },
};

/** The tone of a status; an unknown status is muted rather than an error. */
export function statusTone(kind: StatusKind, status: string): Tone {
  return tones[kind][status] ?? 'muted';
}

/** The i18n key of a status label (the labels already exist for each kind). */
export function statusLabelKey(kind: StatusKind, status: string): string {
  switch (kind) {
    case 'lesson':
      return `lessons.status.${status}`;
    case 'recording':
      return `patterns.recordingStatus.${status}`;
    case 'payout':
      return `earnings.status.${status}`;
    case 'application':
      return `adminApps.statuses.${status}`;
    case 'issue':
      return `issues.status.${status}`;
  }
}
