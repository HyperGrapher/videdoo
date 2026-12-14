import { createFileRoute } from '@tanstack/react-router';
import { MessagesPage } from '~/components/messages-page';

export const Route = createFileRoute('/teach/messages')({
  validateSearch: (search: Record<string, unknown>): { c?: string } =>
    typeof search.c === 'string' ? { c: search.c } : {},
  staticData: { layout: 'two-pane' },
  component: TeacherMessages,
});

function TeacherMessages() {
  const { c } = Route.useSearch();
  return <MessagesPage area="teach" conversationId={c} />;
}
