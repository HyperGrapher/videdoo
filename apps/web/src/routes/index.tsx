import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Show } from '@clerk/tanstack-react-start';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { PublicFrame } from '~/components/public-frame';
import { RouterLink } from '~/components/router-link';

export const Route = createFileRoute('/')({ component: Landing });

function Landing() {
  const { t } = useTranslation('common');
  const steps = [1, 2, 3] as const;
  return (
    <PublicFrame>
      <div className="mx-auto flex max-w-3xl flex-col gap-10 py-12">
        <section className="flex flex-col items-start gap-4">
          <h1 className="text-4xl font-semibold tracking-tight text-balance">
            {t('landing.title')}
          </h1>
          <p className="max-w-xl text-lg text-muted-foreground">{t('landing.subtitle')}</p>
          <div className="flex gap-2">
            <Show when="signed-out">
              <RouterLink href="/sign-up" className={buttonVariants({ size: 'lg' })}>
                {t('landing.signUp')}
              </RouterLink>
              <RouterLink
                href="/sign-in"
                className={buttonVariants({ size: 'lg', variant: 'outline' })}
              >
                {t('landing.signIn')}
              </RouterLink>
            </Show>
            <Show when="signed-in">
              <RouterLink href="/home" className={buttonVariants({ size: 'lg' })}>
                {t('landing.openApp')}
              </RouterLink>
            </Show>
            <RouterLink
              href="/teachers"
              className={buttonVariants({ size: 'lg', variant: 'outline' })}
            >
              {t('teachers.title')}
            </RouterLink>
            <RouterLink
              href="/become-a-teacher"
              className={buttonVariants({ size: 'lg', variant: 'ghost' })}
            >
              {t('become.title')}
            </RouterLink>
          </div>
        </section>
        <section aria-labelledby="how-it-works" className="flex flex-col gap-4">
          <h2 id="how-it-works" className="text-xl font-semibold">
            {t('landing.stepsTitle')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-3">
            {steps.map((n) => (
              <Card key={n}>
                <CardHeader>
                  <CardTitle>{t(`landing.step${n}Title`)}</CardTitle>
                </CardHeader>
                <CardContent className="text-sm text-muted-foreground">
                  {t(`landing.step${n}Body`)}
                </CardContent>
              </Card>
            ))}
          </div>
        </section>
      </div>
    </PublicFrame>
  );
}
