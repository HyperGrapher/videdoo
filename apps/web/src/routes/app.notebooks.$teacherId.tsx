import { createFileRoute } from '@tanstack/react-router';
import { NotebookPage } from '~/notes/notebook-page';

export const Route = createFileRoute('/app/notebooks/$teacherId')({ component: StudentNotebook });

function StudentNotebook() {
  const { teacherId } = Route.useParams();
  return <NotebookPage otherUserId={teacherId} backHref="/app/notebooks" />;
}
