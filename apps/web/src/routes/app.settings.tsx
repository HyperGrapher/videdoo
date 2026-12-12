import { createFileRoute } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { useCurrentUser } from '~/components/current-user';
import { LearningProfileForm } from '~/components/learning-profile-form';
import { PreferencesForm } from '~/components/preferences-form';

export const Route = createFileRoute('/app/settings')({ component: Settings });

function Settings() {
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
      <Card>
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
    </>
  );
}
