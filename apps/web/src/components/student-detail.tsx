import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { NotebookEditor } from '@videdoo/call';
import { useQuery } from 'convex/react';
import { ArrowLeftIcon, ClockIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { PageLayout } from '@videdoo/ui/app-shell';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@videdoo/ui/components/ui/tabs';
import { FadeIn } from '@videdoo/ui/motion';
import { Loadable, PersonAvatar, StatusBadge } from '@videdoo/ui/patterns';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import { useTimeZone } from '~/components/student-lesson-parts';
import { NotebookUnavailable } from '~/notes/notebook-page';
import { useLanguageNames } from '~/lib/language-names';
import { useNow } from '~/lib/use-now';
import { useMoney } from '~/lib/use-money';

/** Lessons that still lie ahead or are under way. */
const ONGOING = new Set(['confirmed', 'live', 'awaiting_confirmation']);

function StudentDetailSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <Skeleton className="h-4 w-24" />
      <div className="flex items-center gap-4">
        <Skeleton className="size-16 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-7 w-56" />
          <Skeleton className="h-4 w-44" />
        </div>
      </div>
      <Skeleton className="h-11 w-full" />
      <Skeleton className="h-[420px] w-full rounded-xl" />
    </div>
  );
}

/**
 * One student (spec §9.6): who they are and what they are learning, then the shared notebook and
 * the lessons together as tabs, with a way to message them.
 */
export function StudentDetail({ studentId }: { studentId: string }) {
  const { t, i18n } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const viewerZone = useTimeZone();
  const now = useNow(30_000);
  const book = useQuery(api.notes.notebookWith, { otherUserId: studentId });

  const localTime =
    book?.otherTimeZone != null
      ? new Intl.DateTimeFormat(i18n.language, {
          hour: '2-digit',
          minute: '2-digit',
          timeZone: book.otherTimeZone,
        }).format(now)
      : null;
  const sameClock =
    book?.otherTimeZone != null &&
    new Intl.DateTimeFormat('en', {
      hour: '2-digit',
      minute: '2-digit',
      timeZone: book.otherTimeZone,
    }).format(now) ===
      new Intl.DateTimeFormat('en', {
        hour: '2-digit',
        minute: '2-digit',
        timeZone: viewerZone,
      }).format(now);

  const upcoming = book?.lessons.filter((lesson) => ONGOING.has(lesson.status)) ?? [];
  const past = book?.lessons.filter((lesson) => !ONGOING.has(lesson.status)) ?? [];

  const lessonList = (rows: NonNullable<typeof book>['lessons'], testId: string) => (
    <ul className="flex flex-col divide-y" data-testid={testId}>
      {rows.map((lesson) => (
        <li
          key={lesson.lessonId}
          className="flex flex-wrap items-center justify-between gap-2 py-3 text-sm first:pt-0 last:pb-0"
        >
          <span className="flex flex-col">
            <span className="tabular-nums">{money.dateTime(lesson.startsAt)}</span>
            <span className="text-small text-muted-foreground">
              {names(lesson.language)} · {t(`lessons.kind.${lesson.kind}`)}
            </span>
          </span>
          <StatusBadge kind="lesson" status={lesson.status} />
        </li>
      ))}
    </ul>
  );

  return (
    <PageLayout layout="wide">
      <Loadable loading={book === undefined} skeleton={<StudentDetailSkeleton />}>
        {book ? (
          <FadeIn className="flex min-w-0 flex-col gap-5">
            <RouterLink
              href="/teach/students"
              className="inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground"
              data-testid="notebook-back"
            >
              <ArrowLeftIcon className="size-4" aria-hidden />
              {t('notebooks.students.title')}
            </RouterLink>

            <header className="flex flex-wrap items-start justify-between gap-4">
              <div className="flex min-w-0 items-center gap-4">
                <PersonAvatar person={{ name: book.otherName }} size="xl" />
                <div className="flex min-w-0 flex-col gap-1.5">
                  <h1 className="truncate text-heading font-semibold tracking-tight">
                    {book.otherName}
                  </h1>
                  <p className="text-small text-muted-foreground" data-testid="notebook-meta">
                    {t('notebooks.lessons', { count: book.lessons.length })}
                    {past[0]
                      ? ` · ${t('notebooks.last', { time: money.dateTime(past[0].startsAt) })}`
                      : null}
                  </p>
                  {book.otherTimeZone && localTime ? (
                    <p
                      className="flex items-center gap-1.5 text-small text-muted-foreground"
                      data-testid="student-local-time"
                    >
                      <ClockIcon aria-hidden="true" className="size-3.5" />
                      {sameClock
                        ? t('notebooks.students.sameTime', {
                            zone: book.otherTimeZone.replaceAll('_', ' '),
                          })
                        : t('notebooks.students.localTime', {
                            zone: book.otherTimeZone.replaceAll('_', ' '),
                            time: localTime,
                          })}
                    </p>
                  ) : null}
                </div>
              </div>
              <MessageButton userId={studentId as Id<'users'>} area="teach" />
            </header>

            <section
              aria-label={t('notebooks.learning')}
              className="rounded-xl border bg-card p-4 text-sm"
              data-testid="learning-profile"
            >
              {book.learning ? (
                <div className="flex flex-col gap-1">
                  <p className="font-medium">
                    {t('notebooks.levelFor', {
                      language: names(book.learning.language),
                      level: book.learning.level,
                    })}
                  </p>
                  {book.learning.goals ? (
                    <p className="whitespace-pre-line text-muted-foreground">
                      {t('notebooks.students.goals', { goals: book.learning.goals })}
                    </p>
                  ) : null}
                </div>
              ) : (
                <p className="text-muted-foreground">{t('notebooks.noProfile')}</p>
              )}
            </section>

            <Tabs defaultValue="notebook">
              <TabsList variant="underline" aria-label={t('notebooks.students.tabsLabel')}>
                <TabsTrigger value="notebook" data-testid="student-tab-notebook">
                  {t('notebooks.students.tabNotebook')}
                </TabsTrigger>
                <TabsTrigger value="lessons" data-testid="student-tab-lessons">
                  {t('notebooks.students.tabLessons')}
                  <span className="ml-1.5 rounded-full bg-muted px-1.5 text-caption tabular-nums text-muted-foreground">
                    {book.lessons.length}
                  </span>
                </TabsTrigger>
              </TabsList>
              <TabsContent value="notebook" keepMounted className="flex flex-col gap-3 pt-4">
                <p className="text-small text-muted-foreground">
                  {t('notebooks.shared', { name: book.otherName })}
                </p>
                <Card className="overflow-visible">
                  <CardContent>
                    <NotebookEditor docId={book.docId} name={book.otherName} />
                  </CardContent>
                </Card>
              </TabsContent>
              <TabsContent value="lessons" className="flex flex-col gap-4 pt-4">
                {book.lessons.length === 0 ? (
                  <p className="text-sm text-muted-foreground">{t('notebooks.noLessons')}</p>
                ) : (
                  <div data-testid="notebook-lessons" className="flex flex-col gap-4">
                    {upcoming.length > 0 ? (
                      <Card>
                        <CardContent className="flex flex-col gap-3">
                          <h2 className="text-subheading font-semibold">
                            {t('notebooks.students.upcoming')}
                          </h2>
                          {lessonList(upcoming, 'student-upcoming')}
                        </CardContent>
                      </Card>
                    ) : null}
                    {past.length > 0 ? (
                      <Card>
                        <CardContent className="flex flex-col gap-3">
                          <h2 className="text-subheading font-semibold">
                            {t('notebooks.students.past')}
                          </h2>
                          {lessonList(past, 'student-past')}
                        </CardContent>
                      </Card>
                    ) : null}
                  </div>
                )}
              </TabsContent>
            </Tabs>
          </FadeIn>
        ) : (
          <NotebookUnavailable backHref="/teach/students" />
        )}
      </Loadable>
    </PageLayout>
  );
}
