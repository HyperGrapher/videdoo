import { createFileRoute } from '@tanstack/react-router';
import {
  CalendarIcon,
  NotebookPenIcon,
  PenLineIcon,
  PlayCircleIcon,
  ShieldCheckIcon,
  SparklesIcon,
  StarIcon,
  WifiIcon,
  type LucideIcon,
} from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Show } from '@clerk/tanstack-react-start';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { m, Stagger, StaggerItem } from '@videdoo/ui/motion';
import { HeroLessonCard } from '~/components/landing/hero-lesson-card';
import { PublicFrame } from '~/components/public-frame';
import { RouterLink } from '~/components/router-link';
import { useLanguageNames } from '~/lib/language-names';

export const Route = createFileRoute('/')({ component: Landing });

const LANGUAGES = [
  { code: 'de', flag: '🇩🇪' },
  { code: 'en', flag: '🇬🇧' },
  { code: 'es', flag: '🇪🇸' },
  { code: 'fr', flag: '🇫🇷' },
  { code: 'ja', flag: '🇯🇵' },
  { code: 'tr', flag: '🇹🇷' },
] as const;

const FEATURES: { key: string; icon: LucideIcon }[] = [
  { key: 'f1', icon: PlayCircleIcon },
  { key: 'f2', icon: NotebookPenIcon },
  { key: 'f3', icon: PenLineIcon },
  { key: 'f4', icon: WifiIcon },
  { key: 'f5', icon: CalendarIcon },
  { key: 'f6', icon: ShieldCheckIcon },
];

function Landing() {
  const { t } = useTranslation('common');
  const names = useLanguageNames();
  const steps = [1, 2, 3] as const;

  return (
    <PublicFrame fullWidth>
      <section className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-12 sm:px-6 lg:grid-cols-[1.1fr_1fr] lg:py-20">
        <Stagger className="flex flex-col items-start gap-5">
          <StaggerItem>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-brand/10 px-3 py-1 text-sm font-medium text-brand-emphasis">
              <SparklesIcon className="size-4" aria-hidden="true" />
              {t('landing.eyebrow')}
            </span>
          </StaggerItem>
          <StaggerItem>
            <h1 className="text-4xl font-semibold tracking-tight text-balance sm:text-5xl">
              {t('landing.title')}
            </h1>
          </StaggerItem>
          <StaggerItem>
            <p className="max-w-xl text-lg text-muted-foreground">{t('landing.subtitle')}</p>
          </StaggerItem>
          <StaggerItem>
            <div className="flex flex-wrap gap-2">
              <Show when="signed-out">
                <RouterLink href="/sign-up" className={buttonVariants({ size: 'lg' })}>
                  {t('landing.signUp')}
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
            </div>
          </StaggerItem>
          <StaggerItem>
            <ul aria-label={t('landing.searchLabel')} className="flex flex-wrap gap-2">
              {LANGUAGES.map(({ code, flag }) => (
                <li key={code}>
                  <RouterLink
                    href={`/teachers?language=${code}`}
                    className="inline-flex items-center gap-1.5 rounded-full border bg-card px-3 py-1.5 text-sm font-medium outline-none transition-colors hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50"
                  >
                    <span aria-hidden="true">{flag}</span>
                    {names(code)}
                  </RouterLink>
                </li>
              ))}
            </ul>
          </StaggerItem>
          <StaggerItem>
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <span className="flex text-warning">
                <span className="sr-only">{t('landing.proofLabel')}</span>
                {[1, 2, 3, 4, 5].map((n) => (
                  <StarIcon key={n} className="size-4 fill-current" aria-hidden="true" />
                ))}
              </span>
              {t('landing.proof')}
            </p>
          </StaggerItem>
        </Stagger>
        <HeroLessonCard />
      </section>

      <section
        id="how"
        aria-labelledby="how-it-works"
        className="scroll-mt-16 border-y bg-muted/40"
      >
        <div className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
          <h2 id="how-it-works" className="text-3xl font-semibold tracking-tight">
            {t('landing.stepsTitle')}
          </h2>
          <p className="mt-2 text-muted-foreground">{t('landing.stepsIntro')}</p>
          <ol className="mt-8 grid gap-4 sm:grid-cols-3">
            {steps.map((n) => (
              <li key={n} className="flex flex-col gap-3 rounded-xl border bg-card p-5">
                <span
                  aria-hidden="true"
                  className="flex size-8 items-center justify-center rounded-full bg-brand text-sm font-semibold text-brand-foreground"
                >
                  {n}
                </span>
                <h3 className="text-lg font-semibold">{t(`landing.step${n}Title`)}</h3>
                <p className="text-muted-foreground">{t(`landing.step${n}Body`)}</p>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <section aria-labelledby="features" className="mx-auto max-w-6xl px-4 py-14 sm:px-6">
        <h2 id="features" className="sr-only">
          {t('landing.featuresTitle')}
        </h2>
        <ul className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map(({ key, icon: Icon }) => (
            <m.li
              key={key}
              whileHover={{ y: -3 }}
              transition={{ duration: 0.15 }}
              className="flex flex-col gap-3 rounded-xl border bg-card p-5 hover:shadow-md"
            >
              <span className="flex size-10 items-center justify-center rounded-lg bg-brand/10 text-brand">
                <Icon className="size-5" aria-hidden="true" />
              </span>
              <h3 className="text-lg font-semibold">{t(`landing.${key}Title`)}</h3>
              <p className="text-muted-foreground">{t(`landing.${key}Body`)}</p>
            </m.li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="teach-band" className="mx-auto max-w-6xl px-4 pb-16 sm:px-6">
        <div className="flex flex-col items-start justify-between gap-6 rounded-2xl bg-foreground p-8 text-background lg:flex-row lg:items-center">
          <div className="flex max-w-xl flex-col gap-2">
            <h2 id="teach-band" className="text-2xl font-semibold">
              {t('landing.teachTitle')}
            </h2>
            <p className="opacity-80">{t('landing.teachBody')}</p>
          </div>
          <div className="flex flex-wrap gap-2">
            <RouterLink
              href="/become-a-teacher"
              className={buttonVariants({ size: 'lg', variant: 'secondary' })}
            >
              {t('shell.becomeTeacher')}
            </RouterLink>
          </div>
        </div>
      </section>
    </PublicFrame>
  );
}
