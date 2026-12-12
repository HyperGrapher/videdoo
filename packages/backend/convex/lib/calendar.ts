import { buildCalendar, type IcsEvent, type IcsStatus } from '@videdoo/shared';
import type { Doc } from '../_generated/dataModel';

/** Calendar status of a lesson: waiting, confirmed (or finished), or gone (decision G3). */
export function icsStatusFor(status: Doc<'lessons'>['status']): IcsStatus {
  if (status === 'requested') return 'TENTATIVE';
  if (status === 'declined' || status === 'expired' || status.startsWith('cancelled')) {
    return 'CANCELLED';
  }
  return 'CONFIRMED';
}

export function languageLabel(code: string, uiLanguage: string): string {
  try {
    return new Intl.DisplayNames([uiLanguage], { type: 'language' }).of(code) ?? code;
  } catch {
    return code;
  }
}

export function lessonIcsEvent(
  lesson: Pick<
    Doc<'lessons'>,
    '_id' | 'status' | 'startsAt' | 'endsAt' | 'language' | 'revision' | 'durationMin'
  >,
  options: { otherName: string; uiLanguage: string; url: string },
): IcsEvent {
  const language = languageLabel(lesson.language, options.uiLanguage);
  return {
    uid: `lesson-${lesson._id}@videdoo`,
    sequence: lesson.revision ?? 0,
    status: icsStatusFor(lesson.status),
    startsAt: lesson.startsAt,
    endsAt: lesson.endsAt,
    summary: `videdoo: ${language} with ${options.otherName}`,
    description: options.url,
    url: options.url,
    alarmMinutes: 10,
  };
}

export { buildCalendar };
