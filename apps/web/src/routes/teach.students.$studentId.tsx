import { createFileRoute } from '@tanstack/react-router';
import { StudentDetail } from '~/components/student-detail';
import { NotebookUnavailable } from '~/notes/notebook-page';

export const Route = createFileRoute('/teach/students/$studentId')({
  component: StudentPage,
  staticData: { layout: 'wide' },
  errorComponent: () => <NotebookUnavailable backHref="/teach/students" />,
});

function StudentPage() {
  const { studentId } = Route.useParams();
  return <StudentDetail studentId={studentId} />;
}
