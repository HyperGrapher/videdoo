import { useEffect, useRef } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from '@videdoo/ui/components/ui/toast';
import { Presence, PresenceItem } from '@videdoo/ui/motion';
import type { TeacherLesson } from '~/lib/teacher-lessons';
import { RequestCard, type LessonDetails } from './request-card';

/**
 * Request cards that collapse out when answered and fade out when they lapse (spec §9.2). A
 * request that lapses while the page is open says so in a toast; the student got the credits back.
 */
export function RequestList({
  requests,
  lessons,
  details,
  now,
  headingLevel,
}: {
  /** The requests to show, in order. */
  requests: TeacherLesson[];
  /** All the teacher's lessons, to tell a lapsed request from an answered one. */
  lessons: TeacherLesson[];
  details: LessonDetails | undefined;
  now: number;
  headingLevel?: 2 | 3;
}) {
  useExpiredToasts(requests, lessons, now);
  return (
    <div className="flex flex-col" data-testid="request-list">
      <Presence>
        {requests.map((lesson) => (
          <PresenceItem key={lesson._id} className="pb-3 last:pb-0">
            <RequestCard
              lesson={lesson}
              detail={details?.lessons[lesson._id]}
              now={now}
              headingLevel={headingLevel}
            />
          </PresenceItem>
        ))}
      </Presence>
    </div>
  );
}

function useExpiredToasts(requests: TeacherLesson[], lessons: TeacherLesson[], now: number) {
  const { t } = useTranslation('common');
  const shown = useRef<Set<string> | null>(null);
  useEffect(() => {
    const ids = new Set(requests.map((lesson) => lesson._id as string));
    const before = shown.current;
    shown.current = ids;
    if (!before) return;
    for (const id of before) {
      if (ids.has(id)) continue;
      const lesson = lessons.find((row) => row._id === id);
      if (!lesson) continue;
      const lapsed =
        lesson.status === 'expired' ||
        (lesson.status === 'requested' && (lesson.requestExpiresAt ?? Infinity) <= now);
      if (lapsed) toast({ title: t('requests.expired', { name: lesson.studentName }) });
    }
  }, [requests, lessons, now, t]);
}
