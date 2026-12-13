import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { CallRoom } from '~/call/lesson-rooms';
import { RequireUser } from '~/components/guards';

export const Route = createFileRoute('/studio/$lessonId')({ component: Studio });

/** The teacher studio in a browser tab, for development and tests; the Windows app is the real one. */
function Studio() {
  const { lessonId } = Route.useParams();
  return (
    <RequireUser>
      {() => <CallRoom lessonId={lessonId as Id<'lessons'>} side="teacher" />}
    </RequireUser>
  );
}
