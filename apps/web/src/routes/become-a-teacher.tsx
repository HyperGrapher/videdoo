import { Show } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { useCurrentUser } from '~/components/current-user';
import { PublicFrame } from '~/components/public-frame';
import { RouterLink } from '~/components/router-link';

export const Route = createFileRoute('/become-a-teacher')({ component: BecomeATeacher });

function BecomeATeacher() {
  const { t } = useTranslation('common');
  const state = useCurrentUser();
  const isTeacher = state.status === 'ready' && state.user.roles.includes('teacher');
  const steps = [1, 2, 3] as const;

  return (
    <PublicFrame>
      <div className="mx-auto flex max-w-3xl flex-col gap-8 py-10">
        <section className="flex flex-col items-start gap-4">
          <h1 className="text-3xl font-semibold tracking-tight text-balance">
            {t('become.title')}
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">{t('become.subtitle')}</p>
          <Show when="signed-out">
            <RouterLink href="/sign-up" className={buttonVariants({ size: 'lg' })}>
              {t('become.signUp')}
            </RouterLink>
          </Show>
          <Show when="signed-in">
            {isTeacher ? (
              <RouterLink href="/teach" className={buttonVariants({ size: 'lg' })}>
                {t('become.goTeach')}
              </RouterLink>
            ) : (
              <RouterLink href="/teach/apply" className={buttonVariants({ size: 'lg' })}>
                {t('become.apply')}
              </RouterLink>
            )}
          </Show>
        </section>

        <section aria-labelledby="teacher-types" className="grid gap-4 sm:grid-cols-2">
          <h2 id="teacher-types" className="sr-only">
            {t('teachers.type')}
          </h2>
          {(['professional', 'community'] as const).map((type) => (
            <Card key={type}>
              <CardHeader>
                <CardTitle>
                  <h3>{t(`become.${type}Title`)}</h3>
                </CardTitle>
              </CardHeader>
              <CardContent className="text-sm text-muted-foreground">
                {t(`become.${type}Body`)}
              </CardContent>
            </Card>
          ))}
        </section>

        <section aria-labelledby="teacher-steps" className="flex flex-col gap-4">
          <h2 id="teacher-steps" className="text-xl font-semibold">
            {t('become.stepsTitle')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {steps.map((n) => (
              <Card key={n}>
                <CardHeader>
                  <CardTitle>
                    <h3>{t(`become.step${n}Title`)}</h3>
                  </CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {t(`become.step${n}Body`)}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </PublicFrame>
  );
}
