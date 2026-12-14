import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '~/components/settings-page';

export const Route = createFileRoute('/app/settings')({
  component: Settings,
  staticData: { layout: 'wide' },
});

function Settings() {
  return <SettingsPage mode="student" />;
}
