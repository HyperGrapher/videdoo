import type { Id } from '@videdoo/backend/dataModel';
import { createFileRoute } from '@tanstack/react-router';
import { CallRoom } from '@videdoo/call';
import { WebCallHost } from '~/components/call-host';
import { RequireUser } from '~/components/guards';

export const Route = createFileRoute('/lesson/$lessonId')({ component: StudentRoom });

function StudentRoom() {
  const { lessonId } = Route.useParams();
  return (
    <RequireUser>
      {() => (
        <WebCallHost>
          <CallRoom lessonId={lessonId as Id<'lessons'>} side="student" />
        </WebCallHost>
      )}
    </RequireUser>
  );
}
