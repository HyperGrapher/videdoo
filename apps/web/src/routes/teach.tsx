import { Outlet, createFileRoute, useLocation } from '@tanstack/react-router';
import { AppFrame } from '~/components/app-frame';
import { RoleGate } from '~/components/guards';
import { RecordingBanner } from '~/components/recording-banner';

export const Route = createFileRoute('/teach')({ component: TeacherLayout });

const OWN_BANNER = new Set(['/teach', '/teach/lessons', '/teach/pricing', '/teach/earnings']);

function TeacherLayout() {
  // Pages with a rail show the upload banner in their main column; the others show it on top.
  const pathname = useLocation({ select: (location) => location.pathname.replace(/\/$/, '') });
  const ownBanner = OWN_BANNER.has(pathname);
  return (
    <AppFrame area="teacher">
      {(user) => (
        <RoleGate user={user} area="teacher">
          {ownBanner ? null : <RecordingBanner className="mb-4" />}
          <Outlet />
        </RoleGate>
      )}
    </AppFrame>
  );
}
