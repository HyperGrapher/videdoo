import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { SearchIcon, UsersIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card } from '@videdoo/ui/components/ui/card';
import { Input } from '@videdoo/ui/components/ui/input';
import { Stagger, StaggerItem } from '@videdoo/ui/motion';
import {
  EmptyState,
  Loadable,
  PageHeader,
  PersonAvatar,
  SkeletonPersonRow,
} from '@videdoo/ui/patterns';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import { useTimeZone } from '~/components/student-lesson-parts';
import { useLanguageNames } from '~/lib/language-names';
import { filterByName } from '~/lib/student-search';

export const Route = createFileRoute('/teach/students/')({
  component: Students,
  staticData: { layout: 'feed' },
});

/** The teacher's students (spec §9.6): a searchable list with the next and the last lesson. */
function Students() {
  const { t, i18n } = useTranslation('common');
  const names = useLanguageNames();
  const timeZone = useTimeZone();
  const students = useQuery(api.notes.myStudents);
  const [query, setQuery] = useState('');
  const date = new Intl.DateTimeFormat(i18n.language, {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    timeZone,
  });
  const day = new Intl.DateTimeFormat(i18n.language, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone,
  });
  const shown = students ? filterByName(students, query) : [];

  return (
    <PageLayout layout="feed">
      <PageHeader title={t('notebooks.students.title')} subtitle={t('notebooks.students.intro')} />
      <Loadable
        loading={students === undefined}
        skeleton={
          <Card>
            <div className="flex flex-col gap-4 p-4">
              {[0, 1, 2].map((index) => (
                <SkeletonPersonRow key={index} />
              ))}
            </div>
          </Card>
        }
      >
        {students && students.length === 0 ? (
          <Card data-testid="no-students">
            <EmptyState
              icon={UsersIcon}
              headingLevel={2}
              title={t('notebooks.students.emptyTitle')}
              body={t('notebooks.students.empty')}
            />
          </Card>
        ) : (
          <>
            <search className="relative">
              <SearchIcon
                aria-hidden="true"
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                type="search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
                placeholder={t('notebooks.students.searchPlaceholder')}
                aria-label={t('notebooks.students.searchLabel')}
                maxLength={100}
                className="h-10 pl-9"
              />
            </search>
            {shown.length === 0 ? (
              <p className="text-muted-foreground" data-testid="students-no-match">
                {t('notebooks.students.noMatch', { query: query.trim() })}
              </p>
            ) : (
              <Stagger as="ul" className="flex flex-col gap-3">
                {shown.map((student) => (
                  <StaggerItem as="li" key={student.studentId}>
                    <Card data-testid="student-card" className="gap-3">
                      <div className="flex flex-wrap items-start justify-between gap-3 px-(--card-spacing)">
                        <div className="flex min-w-0 items-center gap-3">
                          <PersonAvatar person={{ name: student.name }} size="lg" />
                          <div className="flex min-w-0 flex-col gap-1">
                            <h2 className="truncate font-medium">
                              <RouterLink
                                href={`/teach/students/${student.studentId}`}
                                className="rounded-sm outline-none hover:underline focus-visible:ring-3 focus-visible:ring-ring/50"
                              >
                                {student.name}
                              </RouterLink>
                            </h2>
                            <p className="flex flex-wrap items-center gap-x-2 gap-y-1 text-small text-muted-foreground">
                              <span className="rounded-full bg-muted px-2 py-0.5 text-foreground">
                                {names(student.language)}
                                {student.level ? ` · ${student.level}` : ''}
                              </span>
                              <span>{t('notebooks.lessons', { count: student.lessons })}</span>
                            </p>
                          </div>
                        </div>
                        <div className="flex flex-wrap gap-2">
                          <RouterLink
                            href={`/teach/students/${student.studentId}`}
                            className={buttonVariants({ variant: 'outline' })}
                          >
                            {t('notebooks.open')}
                          </RouterLink>
                          <MessageButton userId={student.studentId} area="teach" />
                        </div>
                      </div>
                      <dl className="grid gap-x-6 gap-y-1 border-t px-(--card-spacing) pt-3 text-small sm:grid-cols-2">
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">
                            {t('notebooks.students.nextLabel')}
                          </dt>
                          <dd data-testid="student-next">
                            {student.nextAt
                              ? date.format(student.nextAt)
                              : t('notebooks.students.noNext')}
                          </dd>
                        </div>
                        <div className="flex gap-1.5">
                          <dt className="text-muted-foreground">
                            {t('notebooks.students.lastLabel')}
                          </dt>
                          <dd data-testid="student-last">
                            {student.lastPastAt
                              ? day.format(student.lastPastAt)
                              : t('notebooks.students.noLast')}
                          </dd>
                        </div>
                      </dl>
                    </Card>
                  </StaggerItem>
                ))}
              </Stagger>
            )}
          </>
        )}
      </Loadable>
    </PageLayout>
  );
}
