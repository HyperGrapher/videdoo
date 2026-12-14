import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useState } from 'react';
import { CallRoom } from '@videdoo/call';
import { WebCallHost } from '~/components/call-host';
import { RequireUser } from '~/components/guards';
import { AppFrame } from '~/components/app-frame';
import { FinishedLesson, NOT_HELD } from '~/components/finished-lesson';

export const Route = createFileRoute('/lesson/$lessonId')({
  component: StudentRoom,
  staticData: { layout: 'dashboard' },
});

/**
 * Statuses of a lesson that is over: its page shows the recording, notes and chat. A lesson that
 * never took place (`NOT_HELD`) opens its details in the shell too, not the room.
 */
const ENDED = new Set([
  'awaiting_confirmation',
  'completed',
  'no_show_student',
  'no_show_teacher',
  'in_issue',
  'resolved',
]);

/**
 * The student's lesson page. A lesson that was already over when the page opened is shown in the
 * student shell (design spec §8.6); otherwise the full-screen room, which shows its own ended
 * state when the lesson ends during the call.
 */
function StudentRoom() {
  const { lessonId } = Route.useParams();
  return <RequireUser>{() => <LessonGate lessonId={lessonId as Id<'lessons'>} />}</RequireUser>;
}

function LessonGate({ lessonId }: { lessonId: Id<'lessons'> }) {
  const room = useQuery(api.calls.roomState, { lessonId });
  // Decided once, from the first answer, so a call that ends stays in the room.
  const [over, setOver] = useState<boolean | null>(null);
  if (over === null && room !== undefined) {
    setOver(room !== null && (ENDED.has(room.status) || NOT_HELD.has(room.status)));
  }
  if (over === null) return null;
  if (over) {
    return <AppFrame area="student">{() => <FinishedLesson lessonId={lessonId} />}</AppFrame>;
  }
  return (
    <WebCallHost>
      <CallRoom lessonId={lessonId} side="student" />
    </WebCallHost>
  );
}
