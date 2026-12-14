import { createFileRoute } from '@tanstack/react-router';
import { SettingsPage } from '~/components/settings-page';

/** Settings inside the teaching shell (design spec §9.9): the same page with the Teaching section. */
export const Route = createFileRoute('/teach/settings')({
  component: Settings,
  staticData: { layout: 'wide' },
});

function Settings() {
  return <SettingsPage mode="teacher" />;
}
