import { Outlet, createFileRoute } from '@tanstack/react-router';
import { AppFrame } from '~/components/app-frame';
import { RoleGate } from '~/components/guards';

export const Route = createFileRoute('/teach')({ component: TeacherLayout });

function TeacherLayout() {
  return (
    <AppFrame area="teacher">
      {(user) => (
        <RoleGate user={user} area="teacher">
          <Outlet />
        </RoleGate>
      )}
    </AppFrame>
  );
}
