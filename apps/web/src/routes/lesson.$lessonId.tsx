import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { CallRoom } from '~/call/lesson-rooms';
import { RequireUser } from '~/components/guards';

export const Route = createFileRoute('/lesson/$lessonId')({ component: StudentRoom });

function StudentRoom() {
  const { lessonId } = Route.useParams();
  return (
    <RequireUser>
      {() => <CallRoom lessonId={lessonId as Id<'lessons'>} side="student" />}
    </RequireUser>
  );
}
