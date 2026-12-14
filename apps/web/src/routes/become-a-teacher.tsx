import { Show } from '@clerk/tanstack-react-start';
import { createFileRoute } from '@tanstack/react-router';
import { CheckIcon } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { m, Stagger, StaggerItem } from '@videdoo/ui/motion';
import { useCurrentUser } from '~/components/current-user';
import { PublicFrame } from '~/components/public-frame';
import { RouterLink } from '~/components/router-link';

export const Route = createFileRoute('/become-a-teacher')({ component: BecomeATeacher });

function BecomeATeacher() {
  const { t } = useTranslation('common');
  const state = useCurrentUser();
  const isTeacher = state.status === 'ready' && state.user.roles.includes('teacher');
  const steps = [1, 2, 3, 4] as const;
  const requirements = [1, 2, 3, 4, 5] as const;

  /** Sign up first when signed out; the same button leads on to the application. */
  const cta = (size: 'lg') => (
    <>
      <Show when="signed-out">
        <RouterLink href="/sign-up" className={buttonVariants({ size })}>
          {t('become.signUp')}
        </RouterLink>
      </Show>
      <Show when="signed-in">
        {isTeacher ? (
          <RouterLink href="/teach" className={buttonVariants({ size })}>
            {t('become.goTeach')}
          </RouterLink>
        ) : (
          <RouterLink href="/teach/apply" className={buttonVariants({ size })}>
            {t('become.apply')}
          </RouterLink>
        )}
      </Show>
    </>
  );

  return (
    <PublicFrame fullWidth>
      <div className="mx-auto flex max-w-5xl flex-col gap-14 px-4 py-12 sm:px-6 lg:py-16">
        <Stagger className="flex flex-col items-start gap-4">
          <StaggerItem>
            <span className="inline-flex rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand-emphasis">
              {t('become.eyebrow')}
            </span>
          </StaggerItem>
          <StaggerItem>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              {t('become.title')}
            </h1>
          </StaggerItem>
          <StaggerItem>
            <p className="max-w-2xl text-lg text-muted-foreground">{t('become.subtitle')}</p>
          </StaggerItem>
          <StaggerItem>
            <div className="flex flex-wrap gap-2">{cta('lg')}</div>
          </StaggerItem>
        </Stagger>

        <section aria-labelledby="teacher-types" className="flex flex-col gap-4">
          <h2 id="teacher-types" className="text-2xl font-semibold tracking-tight">
            {t('become.compareTitle')}
          </h2>
          <div className="grid gap-4 sm:grid-cols-2">
            {(['professional', 'community'] as const).map((type) => (
              <m.article
                key={type}
                whileHover={{ y: -3 }}
                transition={{ duration: 0.15 }}
                className="flex flex-col gap-3 rounded-xl border bg-card p-6 hover:shadow-md"
              >
                <h3 className="text-xl font-semibold">{t(`become.${type}Title`)}</h3>
                <p className="text-muted-foreground">{t(`become.${type}Body`)}</p>
                <ul className="flex flex-col gap-2 text-sm">
                  {([1, 2, 3] as const).map((n) => (
                    <li key={n} className="flex items-start gap-2">
                      <CheckIcon className="mt-0.5 size-4 shrink-0 text-brand" aria-hidden="true" />
                      {t(`become.${type}Point${n}`)}
                    </li>
                  ))}
                </ul>
              </m.article>
            ))}
          </div>
        </section>

        <section aria-labelledby="teacher-requirements" className="flex flex-col gap-4">
          <h2 id="teacher-requirements" className="text-2xl font-semibold tracking-tight">
            {t('become.requirementsTitle')}
          </h2>
          <ul className="grid gap-3 rounded-xl border bg-card p-6 sm:grid-cols-2">
            {requirements.map((n) => (
              <li key={n} className="flex items-start gap-3">
                <span className="mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full bg-brand text-brand-foreground">
                  <CheckIcon className="size-3.5" aria-hidden="true" />
                </span>
                {t(`become.req${n}`)}
              </li>
            ))}
          </ul>
        </section>

        <section aria-labelledby="teacher-steps" className="flex flex-col gap-4">
          <h2 id="teacher-steps" className="text-2xl font-semibold tracking-tight">
            {t('become.stepsTitle')}
          </h2>
          <ol className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((n) => (
              <li key={n} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                <span
                  aria-hidden="true"
                  className="flex size-8 items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-foreground"
                >
                  {n}
                </span>
                <h3 className="text-lg font-semibold">{t(`become.step${n}Title`)}</h3>
                <p className="text-sm text-muted-foreground">{t(`become.step${n}Body`)}</p>
              </li>
            ))}
          </ol>
        </section>

        <section
          aria-labelledby="teacher-cta"
          className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-foreground p-8 text-background sm:flex-row sm:items-center"
        >
          <div className="flex max-w-xl flex-col gap-2">
            <h2 id="teacher-cta" className="text-2xl font-semibold">
              {t('become.ctaTitle')}
            </h2>
            <p className="opacity-80">{t('become.ctaBody')}</p>
          </div>
          <div className="flex flex-wrap gap-2">{cta('lg')}</div>
        </section>
      </div>
    </PublicFrame>
  );
}
