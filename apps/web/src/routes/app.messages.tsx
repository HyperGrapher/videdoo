import { createFileRoute } from '@tanstack/react-router';
import { MessagesPage } from '~/components/messages-page';

export const Route = createFileRoute('/app/messages')({
  validateSearch: (search: Record<string, unknown>): { c?: string } =>
    typeof search.c === 'string' ? { c: search.c } : {},
  staticData: { layout: 'two-pane' },
  component: StudentMessages,
});

function StudentMessages() {
  const { c } = Route.useSearch();
  return <MessagesPage area="app" conversationId={c} />;
}
