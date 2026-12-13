import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { RouterLink } from '~/components/router-link';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';
import { NotebookEditor } from './notes-panels';

/** One notebook outside lessons: for the student at /app/notebooks/:id, for the teacher at /teach/students/:id. */
export function NotebookPage({ otherUserId, backHref }: { otherUserId: string; backHref: string }) {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const normalized = otherUserId as Id<'users'>;
  const book = useQuery(api.notes.notebookWith, { otherUserId: normalized });

  if (book === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <>
      <RouterLink href={backHref} className="text-sm underline underline-offset-4">
        {book.myRole === 'teacher' ? t('notebooks.students.title') : t('notebooks.back')}
      </RouterLink>
      <h1 className="text-2xl font-semibold tracking-tight">
        {t('notebooks.with', { name: book.otherName })}
      </h1>
      <NotebookEditor docId={book.docId} name={book.otherName} />
      {book.myRole === 'teacher' ? (
        <Card>
          <CardContent className="flex flex-col gap-1 text-sm" data-testid="learning-profile">
            <h2 className="font-medium">{t('notebooks.learning')}</h2>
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
          </CardContent>
        </Card>
      ) : null}
      <section aria-labelledby="together" className="flex flex-col gap-2">
        <h2 id="together" className="text-lg font-semibold">
          {t('notebooks.pastLessons')}
        </h2>
        {book.lessons.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('notebooks.noLessons')}</p>
        ) : (
          <ul className="flex flex-col gap-1 text-sm">
            {book.lessons.map((lesson) => (
              <li key={lesson.lessonId}>
                {money.dateTime(lesson.startsAt)} · {names(lesson.language)} ·{' '}
                {t(`lessons.kind.${lesson.kind}`)} · {t(`lessons.status.${lesson.status}`)}
              </li>
            ))}
          </ul>
        )}
      </section>
    </>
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
