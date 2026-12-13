import { createFileRoute } from '@tanstack/react-router';
import { NotebookPage, NotebookUnavailable } from '~/notes/notebook-page';

export const Route = createFileRoute('/app/notebooks/$teacherId')({
  component: StudentNotebook,
  errorComponent: () => <NotebookUnavailable backHref="/app/notebooks" />,
});

function StudentNotebook() {
  const { teacherId } = Route.useParams();
  return <NotebookPage otherUserId={teacherId} backHref="/app/notebooks" />;
}
