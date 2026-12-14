import { Outlet, createFileRoute, useLocation } from '@tanstack/react-router';
import { AppFrame } from '~/components/app-frame';
import { RoleGate } from '~/components/guards';
import { RecordingBanner } from '~/components/recording-banner';

export const Route = createFileRoute('/teach')({ component: TeacherLayout });

function TeacherLayout() {
  // The dashboard shows the upload banner under its header; other teacher pages show it on top.
  const pathname = useLocation({ select: (location) => location.pathname });
  const dashboard = pathname === '/teach' || pathname === '/teach/';
  return (
    <AppFrame area="teacher">
      {(user) => (
        <RoleGate user={user} area="teacher">
          {dashboard ? null : <RecordingBanner className="mb-4" />}
          <Outlet />
        </RoleGate>
      )}
    </AppFrame>
  );
}
