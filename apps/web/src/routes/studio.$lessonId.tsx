import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { CallRoom } from '@videdoo/call';
import { WebCallHost } from '~/components/call-host';
import { RequireUser } from '~/components/guards';

export const Route = createFileRoute('/studio/$lessonId')({ component: Studio });

/** The teacher studio in a browser tab, for development and tests; the Windows app is the real one. */
function Studio() {
  const { lessonId } = Route.useParams();
  return (
    <RequireUser>
      {() => (
        <WebCallHost>
          <CallRoom lessonId={lessonId as Id<'lessons'>} side="teacher" />
        </WebCallHost>
      )}
    </RequireUser>
  );
}
