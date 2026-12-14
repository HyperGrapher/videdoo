import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { CallRoom } from '@videdoo/call';
import { WebCallHost } from '~/components/call-host';
import { RequireUser } from '~/components/guards';

export const Route = createFileRoute('/studio/$lessonId')({ component: Studio });

/**
 * The teacher studio in a browser tab (plan/07 "Recording in a browser"): the lesson is recorded
 * in the browser and uploaded afterwards. The Windows app is the other way to teach.
 */
function Studio() {
  const { lessonId } = Route.useParams();
  return (
    <RequireUser>
      {() => (
        <WebCallHost teacher>
          <CallRoom lessonId={lessonId as Id<'lessons'>} side="teacher" />
        </WebCallHost>
      )}
    </RequireUser>
  );
}
