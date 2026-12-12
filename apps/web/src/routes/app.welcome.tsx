import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { useCurrentUser } from '~/components/current-user';
import { LearningProfileForm } from '~/components/learning-profile-form';

export const Route = createFileRoute('/app/welcome')({ component: Welcome });

/** After sign-up: the learning profile (decision G4). Skippable. */
function Welcome() {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const state = useCurrentUser();
  if (state.status !== 'ready') return null;
  const goHome = () => void navigate({ to: '/app' });

  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h1>{t('welcome.title')}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-4">
        <p className="text-sm text-muted-foreground">{t('welcome.body')}</p>
        <LearningProfileForm
          initial={state.user.learning}
          submitLabel={t('welcome.save')}
          onSaved={goHome}
          secondaryAction={
            <Button type="button" variant="ghost" onClick={goHome}>
              {t('welcome.skip')}
            </Button>
          }
        />
      </CardContent>
    </Card>
  );
}
