import { useTranslation } from 'react-i18next';
import { buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { useCurrentUser } from './current-user';
import { LearningProfileForm } from './learning-profile-form';
import { PreferencesForm } from './preferences-form';
import { RouterLink } from './router-link';
import { CalendarFeedCard, EmailNotificationsCard } from './settings-notifications';
import { ServiceStatus } from './health-card';

/**
 * The settings page of both modes (design spec §8.11 and §9.9): learning mode shows the learning
 * profile, teaching mode shows a Teaching section with links to Pricing and Calendar instead.
 */
export function SettingsPage({ mode }: { mode: 'student' | 'teacher' }) {
  const { t } = useTranslation('common');
  const state = useCurrentUser();
  if (state.status !== 'ready') return null;
  const { user } = state;

  return (
    <>
      <h1 className="text-2xl font-semibold tracking-tight">{t('settings.title')}</h1>
      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('settings.preferencesTitle')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <PreferencesForm
            initial={{
              uiLanguage: user.uiLanguage,
              timeZone: user.timeZone,
              displayCurrency: user.displayCurrency,
            }}
          />
        </CardContent>
      </Card>
      {mode === 'student' ? (
        <Card id="learning" className="scroll-mt-20">
          <CardHeader>
            <CardTitle>
              <h2>{t('settings.learningTitle')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-4">
            <p className="text-sm text-muted-foreground">{t('settings.learningBody')}</p>
            <LearningProfileForm initial={user.learning} submitLabel={t('settings.save')} />
          </CardContent>
        </Card>
      ) : (
        <Card data-testid="settings-teaching">
          <CardHeader>
            <CardTitle>
              <h2>{t('settings.teachingTitle')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{t('settings.teachingBody')}</p>
            <div className="flex flex-wrap gap-2">
              <RouterLink href="/teach/pricing" className={buttonVariants({ variant: 'outline' })}>
                {t('nav.pricing')}
              </RouterLink>
              <RouterLink
                href="/teach/availability"
                className={buttonVariants({ variant: 'outline' })}
              >
                {t('nav.calendar')}
              </RouterLink>
            </div>
          </CardContent>
        </Card>
      )}
      <EmailNotificationsCard enabled={user.emailNotifications} />
      <CalendarFeedCard />
      {user.roles.includes('teacher') ? null : (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t('teachHome.applyTitle')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col items-start gap-3">
            <p className="text-sm text-muted-foreground">{t('teachHome.applyBody')}</p>
            <RouterLink href="/become-a-teacher" className={buttonVariants({ variant: 'outline' })}>
              {t('teachHome.applyLink')}
            </RouterLink>
          </CardContent>
        </Card>
      )}
      <Card data-testid="settings-about">
        <CardHeader>
          <CardTitle>
            <h2>{t('settings.aboutTitle')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <span className="text-sm text-muted-foreground">{t('settings.serviceStatus')}</span>
          <ServiceStatus />
        </CardContent>
      </Card>
    </>
  );
}
