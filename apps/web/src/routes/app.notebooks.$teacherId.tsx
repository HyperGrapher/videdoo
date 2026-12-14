import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { m, useReducedMotion } from '@videdoo/ui/motion';
import { Loadable } from '@videdoo/ui/patterns';
import {
  NotebookList,
  NotebookListSkeleton,
  NotebookPage,
  NotebookUnavailable,
} from '~/notes/notebook-page';

export const Route = createFileRoute('/app/notebooks/$teacherId')({
  component: StudentNotebook,
  staticData: { layout: 'two-pane' },
  errorComponent: () => <NotebookUnavailable backHref="/app/notebooks" />,
});

/** One notebook beside the list; on phones the notebook alone, sliding in, with a back link. */
function StudentNotebook() {
  const { t } = useTranslation('common');
  const { teacherId } = Route.useParams();
  const notebooks = useQuery(api.notes.myNotebooks);
  const reduce = useReducedMotion();
  return (
    <PageLayout
      layout="two-pane"
      asideLabel={t('notebooks.title')}
      asideClassName="hidden md:flex"
      aside={
        <Loadable loading={notebooks === undefined} skeleton={<NotebookListSkeleton />}>
          {notebooks ? (
            <NotebookList notebooks={notebooks} selectedId={teacherId} titleAs="h2" />
          ) : null}
        </Loadable>
      }
    >
      <m.div
        key={teacherId}
        className="min-w-0"
        initial={{ opacity: 0, x: reduce ? 0 : 16 }}
        animate={{ opacity: 1, x: 0 }}
        transition={{ duration: 0.2, ease: 'easeOut' }}
      >
        <NotebookPage otherUserId={teacherId} backHref="/app/notebooks" backClassName="md:hidden" />
      </m.div>
    </PageLayout>
  );
}
