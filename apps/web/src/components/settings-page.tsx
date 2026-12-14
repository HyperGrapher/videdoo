import { useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { ArrowRightIcon, GraduationCapIcon } from 'lucide-react';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { cn } from '@videdoo/ui/lib/utils';
import { PageHeader, PersonAvatar, SectionCard, SegmentedControl } from '@videdoo/ui/patterns';
import { isTheme, useTheme } from '@videdoo/ui/theme';
import { themeOptions } from '@videdoo/ui/app-shell';
import { useCurrentUser } from './current-user';
import { LearningProfileForm } from './learning-profile-form';
import { OptionSelect } from './option-select';
import { PreferencesForm } from './preferences-form';
import { RouterLink } from './router-link';
import { CalendarFeedCard, EmailNotificationsCard } from './settings-notifications';
import { ServiceStatus } from './health-card';

type SectionId =
  'account' | 'preferences' | 'notifications' | 'calendar' | 'learning' | 'teaching' | 'about';

/** Marks the section nearest the top of the screen as current while the page scrolls. */
function useCurrentSection(ids: SectionId[], ready: boolean): SectionId {
  const [current, setCurrent] = useState<SectionId>(ids[0]!);
  const key = ids.join(',');
  useEffect(() => {
    // The sections only exist once the user has loaded; before that the page renders nothing.
    if (!ready) return;
    const elements = key
      .split(',')
      .map((id) => document.getElementById(id))
      .filter((element): element is HTMLElement => element !== null);
    if (typeof IntersectionObserver === 'undefined' || elements.length === 0) return;
    const visible = new Map<string, number>();
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) visible.set(entry.target.id, entry.boundingClientRect.top);
          else visible.delete(entry.target.id);
        }
        const top = [...visible.entries()].sort((a, b) => a[1] - b[1])[0];
        if (top) setCurrent(top[0] as SectionId);
      },
      // The band under the top bar: a section counts once its top passes 100 px.
      { rootMargin: '-100px 0px -55% 0px' },
    );
    for (const element of elements) observer.observe(element);
    return () => observer.disconnect();
  }, [key, ready]);
  // A link such as /app/settings#learning: the browser looked for it before the sections existed,
  // so scroll to it once they do.
  useEffect(() => {
    if (!ready) return;
    const id = window.location.hash.slice(1);
    if (id && key.split(',').includes(id)) {
      document.getElementById(id)?.scrollIntoView({ block: 'start' });
    }
    // Once per load of the page, not whenever the section list changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready]);
  return current;
}

/**
 * The settings page of both modes (design spec §8.11 and §9.9): a section list (sticky beside the
 * sections, a select on phones) and sections that save on their own. Learning mode shows the
 * learning profile; teaching mode shows a Teaching section with links to Pricing and Calendar.
 */
export function SettingsPage({ mode }: { mode: 'student' | 'teacher' }) {
  const { t } = useTranslation('common');
  const state = useCurrentUser();
  const isTeacher = state.status === 'ready' && state.user.roles.includes('teacher');
  const ids: SectionId[] = [
    'account',
    'preferences',
    'notifications',
    'calendar',
    ...(mode === 'student' ? (['learning'] as const) : []),
    ...(mode === 'teacher' || !isTeacher ? (['teaching'] as const) : []),
    'about',
  ];
  const current = useCurrentSection(ids, state.status === 'ready');
  if (state.status !== 'ready') return null;
  const { user } = state;

  const label = (id: SectionId) =>
    id === 'teaching' && !isTeacher
      ? t('settings.sections.becomeTeacher')
      : t(`settings.sections.${id}`);
  const go = (id: SectionId) => {
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    history.replaceState(null, '', `#${id}`);
  };

  return (
    <div className="flex flex-col gap-4">
      <PageHeader title={t('settings.title')} subtitle={t('settings.subtitle')} />
      <div className="grid items-start gap-6 md:grid-cols-[220px_minmax(0,680px)]">
        <nav aria-label={t('settings.sectionsLabel')} className="md:sticky md:top-[84px]">
          {/* Phones: one select that jumps to a section. */}
          <Field className="md:hidden">
            <FieldLabel htmlFor="settings-section" className="sr-only">
              {t('settings.sectionsLabel')}
            </FieldLabel>
            <OptionSelect
              id="settings-section"
              value={current}
              options={ids.map((id) => ({ value: id, label: label(id) }))}
              onChange={(value) => go(value as SectionId)}
            />
          </Field>
          <ul className="hidden flex-col gap-0.5 md:flex">
            {ids.map((id) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  aria-current={current === id ? 'location' : undefined}
                  onClick={(event) => {
                    event.preventDefault();
                    go(id);
                  }}
                  className={cn(
                    'flex h-9 items-center rounded-lg px-3 text-sm outline-none transition-colors duration-fast hover:bg-muted focus-visible:ring-3 focus-visible:ring-ring/50',
                    current === id
                      ? 'bg-brand-soft font-medium text-brand-soft-foreground hover:bg-brand-soft'
                      : 'text-muted-foreground hover:text-foreground',
                  )}
                >
                  {label(id)}
                </a>
              </li>
            ))}
          </ul>
        </nav>

        <div className="flex min-w-0 flex-col gap-4">
          <div id="account" className="scroll-mt-24">
            <SectionCard
              title={t('settings.sections.account')}
              description={t('settings.accountBody')}
            >
              <div className="flex items-center gap-4">
                <PersonAvatar person={{ name: user.displayName }} size="lg" />
                <div className="grid min-w-0 flex-1 gap-3 sm:grid-cols-2">
                  <Field>
                    <FieldLabel htmlFor="account-name">{t('settings.name')}</FieldLabel>
                    <Input id="account-name" readOnly value={user.displayName} />
                  </Field>
                  <Field>
                    <FieldLabel htmlFor="account-email">{t('settings.email.address')}</FieldLabel>
                    <Input id="account-email" readOnly value={user.email} />
                  </Field>
                </div>
              </div>
            </SectionCard>
          </div>

          <div id="preferences" className="scroll-mt-24">
            <SectionCard title={t('settings.preferencesTitle')}>
              <PreferencesForm
                initial={{
                  uiLanguage: user.uiLanguage,
                  timeZone: user.timeZone,
                  displayCurrency: user.displayCurrency,
                }}
              />
              <ThemeField />
            </SectionCard>
          </div>

          <div id="notifications" className="scroll-mt-24">
            <EmailNotificationsCard enabled={user.emailNotifications} />
          </div>

          <div id="calendar" className="scroll-mt-24">
            <CalendarFeedCard />
          </div>

          {mode === 'student' ? (
            <div id="learning" className="scroll-mt-24">
              <SectionCard
                title={t('settings.learningTitle')}
                description={t('settings.learningBody')}
              >
                <LearningProfileForm
                  initial={user.learning}
                  submitLabel={t('settings.save')}
                  saveBar
                />
              </SectionCard>
            </div>
          ) : null}

          {mode === 'teacher' ? (
            <div id="teaching" className="scroll-mt-24" data-testid="settings-teaching">
              <SectionCard
                title={t('settings.teachingTitle')}
                description={t('settings.teachingBody')}
              >
                <div className="flex flex-wrap gap-2">
                  <RouterLink
                    href="/teach/pricing"
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    {t('nav.pricing')}
                    <ArrowRightIcon aria-hidden />
                  </RouterLink>
                  <RouterLink
                    href="/teach/availability"
                    className={buttonVariants({ variant: 'outline' })}
                  >
                    {t('nav.calendar')}
                    <ArrowRightIcon aria-hidden />
                  </RouterLink>
                </div>
              </SectionCard>
            </div>
          ) : !isTeacher ? (
            <div id="teaching" className="scroll-mt-24">
              <SectionCard title={t('teachHome.applyTitle')}>
                <div className="flex items-start gap-3">
                  <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-brand-soft text-brand-soft-foreground">
                    <GraduationCapIcon className="size-5" aria-hidden />
                  </span>
                  <div className="flex flex-col items-start gap-3">
                    <p className="text-sm text-muted-foreground">{t('teachHome.applyBody')}</p>
                    <RouterLink
                      href="/become-a-teacher"
                      className={buttonVariants({ variant: 'outline' })}
                    >
                      {t('teachHome.applyLink')}
                    </RouterLink>
                  </div>
                </div>
              </SectionCard>
            </div>
          ) : null}

          <div id="about" className="scroll-mt-24" data-testid="settings-about">
            <SectionCard title={t('settings.aboutTitle')}>
              <dl className="grid grid-cols-[auto_1fr] items-center gap-x-6 gap-y-2 text-sm">
                <dt className="text-muted-foreground">{t('settings.serviceStatus')}</dt>
                <dd>
                  <ServiceStatus />
                </dd>
                <dt className="text-muted-foreground">{t('settings.version')}</dt>
                <dd className="font-mono text-small">{__APP_VERSION__}</dd>
              </dl>
            </SectionCard>
          </div>
        </div>
      </div>
    </div>
  );
}

/** Light, dark or system; applies and saves at once, like the account menu. */
function ThemeField() {
  const { t } = useTranslation('common');
  const { theme, setTheme } = useTheme();
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-t pt-3">
      <span className="text-sm font-medium">{t('shell.theme')}</span>
      <SegmentedControl
        label={t('shell.theme')}
        size="sm"
        value={theme}
        onValueChange={(value) => {
          if (isTheme(value)) setTheme(value);
        }}
        options={themeOptions.map(({ value, icon }) => ({
          value,
          icon,
          label: t(`theme.${value}`),
        }))}
      />
    </div>
  );
}
