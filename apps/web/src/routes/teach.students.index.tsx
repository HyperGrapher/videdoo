import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/teach/students/')({ component: Students });

function Students() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const names = useLanguageNames();
  const students = useQuery(api.notes.myStudents);
  if (students === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('notebooks.students.title')}</h1>
      <p className="text-sm text-muted-foreground">{t('notebooks.students.intro')}</p>
      {students.length === 0 ? (
        <p className="text-muted-foreground" data-testid="no-students">
          {t('notebooks.students.empty')}
        </p>
      ) : (
        <ul className="flex flex-col gap-3">
          {students.map((student) => (
            <li key={student.studentId}>
              <Card data-testid="student-card">
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-medium">{student.name}</h2>
                    <p className="text-sm text-muted-foreground">
                      {names(student.language)}
                      {student.level ? ` · ${student.level}` : ''} ·{' '}
                      {t('notebooks.lessons', { count: student.lessons })} ·{' '}
                      {t('notebooks.last', { time: money.dateTime(student.lastAt) })}
                    </p>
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
                </CardContent>
              </Card>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
