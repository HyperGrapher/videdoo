import { Outlet, createFileRoute } from '@tanstack/react-router';
import { AppFrame } from '~/components/app-frame';
import { RoleGate } from '~/components/guards';

export const Route = createFileRoute('/admin')({ component: AdminLayout });

function AdminLayout() {
  return (
    <AppFrame area="admin">
      {(user) => (
        <RoleGate user={user} area="admin">
          <Outlet />
        </RoleGate>
      )}
    </AppFrame>
  );
}
