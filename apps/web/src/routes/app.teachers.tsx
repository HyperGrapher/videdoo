import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { MessageButton } from '~/components/message-button';
import { RouterLink } from '~/components/router-link';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/app/teachers')({ component: MyTeachers });

function MyTeachers() {
  const { t } = useTranslation('common');
  const money = useMoney();
  const teachers = useQuery(api.lessons.myTeachers);

  if (teachers === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('myTeachers.title')}</h1>
      {teachers.length === 0 ? (
        <div className="flex flex-col items-start gap-3" data-testid="no-teachers">
          <p className="text-muted-foreground">{t('myTeachers.empty')}</p>
          <RouterLink href="/teachers" className={buttonVariants()}>
            {t('nav.findTeachers')}
          </RouterLink>
        </div>
      ) : (
        <ul className="flex flex-col gap-3">
          {teachers.map((teacher) => (
            <li key={teacher.teacherId}>
              <Card data-testid="my-teacher">
                <CardContent className="flex flex-wrap items-center justify-between gap-3">
                  <div className="flex flex-col gap-1">
                    <h2 className="font-medium">
                      <RouterLink
                        href={`/teachers/${teacher.profileId}`}
                        className="underline underline-offset-4"
                      >
                        {teacher.displayName}
                      </RouterLink>
                    </h2>
                    <p className="text-sm text-muted-foreground">{teacher.headline}</p>
                    <p className="text-sm">
                      {t('myTeachers.lessons', { count: teacher.lessonCount })}
                      {teacher.nextLessonAt
                        ? ` · ${t('myTeachers.next', { time: money.dateTime(teacher.nextLessonAt) })}`
                        : teacher.lastLessonAt
                          ? ` · ${t('myTeachers.last', { time: money.dateTime(teacher.lastLessonAt) })}`
                          : ''}
                    </p>
                    {teacher.package ? (
                      <p className="text-sm">
                        {t('myTeachers.package', {
                          left: teacher.package.lessonsLeft,
                          date: money.dateTime(teacher.package.expiresAt),
                        })}
                      </p>
                    ) : null}
                  </div>
                  <div className="flex flex-wrap gap-2">
                    <RouterLink
                      href={`/teachers/${teacher.profileId}`}
                      className={buttonVariants({ variant: 'outline' })}
                    >
                      {t('myTeachers.bookAgain')}
                    </RouterLink>
                    <MessageButton userId={teacher.teacherId} area="app" />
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
