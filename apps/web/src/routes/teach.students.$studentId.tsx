import { createFileRoute } from '@tanstack/react-router';
import { NotebookPage, NotebookUnavailable } from '~/notes/notebook-page';

export const Route = createFileRoute('/teach/students/$studentId')({
  component: StudentPage,
  errorComponent: () => <NotebookUnavailable backHref="/teach/students" />,
});

function StudentPage() {
  const { studentId } = Route.useParams();
  return <NotebookPage otherUserId={studentId} backHref="/teach/students" />;
}
