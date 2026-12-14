import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { ArrowLeftIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { FadeIn } from '@videdoo/ui/motion';
import { Loadable, PersonAvatar, PersonRow, SectionCard, StatusBadge } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import { useTimeZone } from '~/components/student-lesson-parts';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';
import { NotebookEditor } from '@videdoo/call';

interface NotebookPageProps {
  otherUserId: string;
  backHref: string;
  /** The back link's text; defaults by role ("All notebooks" or "Students"). */
  backLabel?: string;
  /** Classes for the back link, e.g. `md:hidden` when the list is beside the notebook. */
  backClassName?: string;
  /** `h2` where the page's h1 is the list beside it. */
  titleAs?: 'h1' | 'h2';
}

/** The notebook pane's shape while it loads: header, editor, lessons. */
export function NotebookPageSkeleton() {
  return (
    <div className="flex flex-col gap-4" aria-hidden>
      <div className="flex items-center gap-3">
        <Skeleton className="size-12 rounded-full" />
        <div className="flex flex-col gap-2">
          <Skeleton className="h-6 w-56" />
          <Skeleton className="h-4 w-40" />
        </div>
      </div>
      <Skeleton className="h-[420px] w-full rounded-xl" />
      <Skeleton className="h-32 w-full rounded-xl" />
    </div>
  );
}

/**
 * One notebook outside lessons: for the student in the right pane of /app/notebooks, for the
 * teacher at /teach/students/:id. The editor and its sync are the same as in the lesson.
 */
export function NotebookPage({
  otherUserId,
  backHref,
  backLabel,
  backClassName,
  titleAs = 'h1',
}: NotebookPageProps) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const book = useQuery(api.notes.notebookWith, { otherUserId: otherUserId as Id<'users'> });
  const Title = titleAs;

  return (
    <Loadable loading={book === undefined} skeleton={<NotebookPageSkeleton />}>
      {book ? (
        <FadeIn className="flex min-w-0 flex-col gap-4">
          <RouterLink
            href={backHref}
            className={cn(
              'inline-flex w-fit items-center gap-1.5 rounded-sm text-sm text-muted-foreground hover:text-foreground',
              backClassName,
            )}
            data-testid="notebook-back"
          >
            <ArrowLeftIcon className="size-4" aria-hidden />
            {backLabel ??
              (book.myRole === 'teacher' ? t('notebooks.students.title') : t('notebooks.back'))}
          </RouterLink>
          <header className="flex min-w-0 items-center gap-3">
            <PersonAvatar person={{ name: book.otherName }} size="lg" />
            <div className="flex min-w-0 flex-col gap-0.5">
              <Title className="truncate text-heading font-semibold tracking-tight">
                {book.lessons[0]
                  ? t('notebooks.languageWith', {
                      language: names(book.lessons[0].language),
                      name: book.otherName,
                    })
                  : t('notebooks.with', { name: book.otherName })}
              </Title>
              <p className="text-small text-muted-foreground" data-testid="notebook-meta">
                {t('notebooks.lessons', { count: book.lessons.length })}
                {book.lessons[0]
                  ? ` · ${t('notebooks.last', { time: money.dateTime(book.lessons[0].startsAt) })}`
                  : null}
              </p>
            </div>
          </header>
          <p className="text-small text-muted-foreground">
            {t('notebooks.shared', { name: book.otherName })}
          </p>
          <Card className="overflow-visible">
            <CardContent>
              <NotebookEditor docId={book.docId} name={book.otherName} />
            </CardContent>
          </Card>
          {book.myRole === 'teacher' ? (
            <SectionCard title={t('notebooks.learning')}>
              <div className="text-sm" data-testid="learning-profile">
                {book.learning ? (
                  <p>
                    {t('notebooks.levelFor', {
                      language: names(book.learning.language),
                      level: book.learning.level,
                    })}
                  </p>
                ) : (
                  <p className="text-muted-foreground">{t('notebooks.noProfile')}</p>
                )}
              </div>
            </SectionCard>
          ) : null}
          <SectionCard title={t('notebooks.pastLessons')}>
            {book.lessons.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t('notebooks.noLessons')}</p>
            ) : (
              <ul className="flex flex-col divide-y" data-testid="notebook-lessons">
                {book.lessons.map((lesson) => (
                  <li
                    key={lesson.lessonId}
                    className="flex flex-wrap items-center justify-between gap-2 py-2 text-sm first:pt-0 last:pb-0"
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
            )}
          </SectionCard>
        </FadeIn>
      ) : null}
    </Loadable>
  );
}

/** What a notebook route shows when the person has no access (or there is no such notebook). */
export function NotebookUnavailable({ backHref }: { backHref: string }) {
  const { t } = useTranslation('common');
  return (
    <div className="flex flex-col gap-2" data-testid="notebook-unavailable">
      <p role="alert">{t('notebooks.notFound')}</p>
      <RouterLink href={backHref} className="text-sm underline underline-offset-4">
        {t('notebooks.back')}
      </RouterLink>
    </div>
  );
}

/** The student's notebooks as rows; the open one is marked. */
export function NotebookList({
  notebooks,
  selectedId,
  titleAs,
}: {
  notebooks: { teacherId: string; name: string; language: string; lastAt: number }[];
  selectedId?: string;
  titleAs: 'h1' | 'h2';
}) {
  const { t, i18n } = useTranslation('common');
  const names = useLanguageNames();
  const timeZone = useTimeZone();
  const date = new Intl.DateTimeFormat(i18n.language, { dateStyle: 'medium', timeZone });
  const Title = titleAs;
  return (
    <Card className="gap-0 py-0">
      <div className="flex flex-col gap-1 border-b p-4">
        <Title className="text-subheading font-semibold tracking-tight">
          {t('notebooks.title')}
        </Title>
        <p className="text-small text-muted-foreground">{t('notebooks.listNote')}</p>
      </div>
      <ul className="flex flex-col p-2">
        {notebooks.map((notebook) => {
          const selected = notebook.teacherId === selectedId;
          return (
            <li key={notebook.teacherId}>
              <RouterLink
                href={`/app/notebooks/${notebook.teacherId}`}
                aria-current={selected ? 'page' : undefined}
                data-testid="notebook-card"
                className={cn(
                  'block rounded-lg p-2 transition-colors hover:bg-muted',
                  selected && 'bg-brand-soft hover:bg-brand-soft',
                )}
              >
                <PersonRow
                  person={{ name: notebook.name }}
                  meta={`${names(notebook.language)} · ${t('notebooks.last', {
                    time: date.format(notebook.lastAt),
                  })}`}
                />
              </RouterLink>
            </li>
          );
        })}
      </ul>
    </Card>
  );
}

/** The list's shape while it loads. */
export function NotebookListSkeleton() {
  return (
    <Card className="gap-0 py-0" aria-hidden>
      <div className="flex flex-col gap-2 border-b p-4">
        <Skeleton className="h-6 w-32" />
        <Skeleton className="h-4 w-full" />
      </div>
      <div className="flex flex-col gap-2 p-2">
        {[0, 1, 2].map((index) => (
          <div key={index} className="flex items-center gap-3 p-2">
            <Skeleton className="size-10 rounded-full" />
            <div className="flex flex-1 flex-col gap-1.5">
              <Skeleton className="h-4 w-32" />
              <Skeleton className="h-3 w-40" />
            </div>
          </div>
        ))}
      </div>
    </Card>
  );
}
