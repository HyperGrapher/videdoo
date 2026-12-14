import { buildCalendar } from '@videdoo/shared';

/**
 * Downloads one lesson as an `.ics` file. The event id is the one the calendar feed uses, so a
 * calendar that has both shows the lesson once.
 */
export function downloadLessonIcs(lesson: {
  id: string;
  startsAt: number;
  endsAt: number;
  title: string;
  confirmed: boolean;
}) {
  const text = buildCalendar(
    [
      {
        uid: `lesson-${lesson.id}@videdoo`,
        sequence: 0,
        status: lesson.confirmed ? 'CONFIRMED' : 'TENTATIVE',
        startsAt: lesson.startsAt,
        endsAt: lesson.endsAt,
        summary: lesson.title,
        url: `${window.location.origin}/lesson/${lesson.id}`,
        alarmMinutes: 10,
      },
    ],
    { name: 'videdoo', now: Date.now() },
  );
  const url = URL.createObjectURL(new Blob([text], { type: 'text/calendar' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'videdoo-lesson.ics';
  link.click();
  URL.revokeObjectURL(url);
}
