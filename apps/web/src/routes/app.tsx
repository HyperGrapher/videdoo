import { Outlet, createFileRoute } from '@tanstack/react-router';
import { AppFrame } from '~/components/app-frame';

export const Route = createFileRoute('/app')({ component: StudentLayout });

function StudentLayout() {
  return <AppFrame area="student">{() => <Outlet />}</AppFrame>;
}
