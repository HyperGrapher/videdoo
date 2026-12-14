import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { NotebookPenIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { useMediaQuery } from '@videdoo/ui/hooks/use-media-query';
import { PageLayout } from '@videdoo/ui/app-shell';
import { EmptyState, Loadable, PageHeader } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import {
  NotebookList,
  NotebookListSkeleton,
  NotebookPage,
  NotebookPageSkeleton,
} from '~/notes/notebook-page';

export const Route = createFileRoute('/app/notebooks/')({
  component: Notebooks,
  staticData: { layout: 'two-pane' },
});

/**
 * The list of notebooks; on wider screens the most recently used one opens beside it (spec §8.8).
 * Phones show the list only and open a notebook on its own page.
 */
function Notebooks() {
  const { t } = useTranslation('common');
  const notebooks = useQuery(api.notes.myNotebooks);
  // The editor mounts only where the pane is shown, so phones do not sync a hidden notebook.
  const wide = useMediaQuery('(min-width: 768px)');

  if (notebooks !== undefined && notebooks.length === 0) {
    return (
      <>
        <PageHeader title={t('notebooks.title')} subtitle={t('notebooks.intro')} />
        <Card data-testid="no-notebooks">
          <EmptyState
            icon={NotebookPenIcon}
            title={t('notebooks.emptyTitle')}
            body={t('notebooks.empty')}
            headingLevel={2}
            action={
              <RouterLink href="/teachers" className={buttonVariants()}>
                {t('myTeachers.findTeacher')}
              </RouterLink>
            }
          />
        </Card>
      </>
    );
  }
  const first = notebooks?.[0];
  return (
    <PageLayout
      layout="two-pane"
      asideLabel={t('notebooks.title')}
      aside={
        <Loadable loading={notebooks === undefined} skeleton={<NotebookListSkeleton />}>
          {notebooks ? (
            <NotebookList notebooks={notebooks} selectedId={first?.teacherId} titleAs="h1" />
          ) : null}
        </Loadable>
      }
    >
      <div className="hidden md:block">
        {first && wide ? (
          <NotebookPage
            otherUserId={first.teacherId}
            backHref="/app/notebooks"
            backClassName="hidden"
            titleAs="h2"
          />
        ) : (
          <NotebookPageSkeleton />
        )}
      </div>
    </PageLayout>
  );
}
