import { createFileRoute, useNavigate } from '@tanstack/react-router';
import { ArrowLeftIcon, ArrowRightIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { FadeIn } from '@videdoo/ui/motion';
import { ProgressBar, Stepper, SuccessCheck } from '@videdoo/ui/patterns';
import { useCurrentUser } from '~/components/current-user';
import { LearningProfileForm, type LearningStep } from '~/components/learning-profile-form';

export const Route = createFileRoute('/app/welcome')({
  component: Welcome,
  staticData: { layout: 'feed' },
});

const STEPS: LearningStep[] = ['languages', 'level', 'goals'];

/** How long the success check shows before home opens. */
const DONE_MS = 900;

/**
 * After sign-up: the learning profile (decision G4, design spec §8.12) in three steps —
 * languages, level, goals — in a centred card. Skippable at every step.
 */
function Welcome() {
  const { t } = useTranslation('common');
  const navigate = useNavigate();
  const state = useCurrentUser();
  const [index, setIndex] = useState(0);
  const [done, setDone] = useState(false);
  if (state.status !== 'ready') return null;
  const goHome = () => void navigate({ to: '/app' });
  const step = STEPS[index]!;
  const last = index === STEPS.length - 1;

  return (
    <div className="mx-auto flex w-full max-w-[560px] flex-col gap-4 pt-2 md:pt-6">
      <Card>
        <CardContent className="flex flex-col gap-5">
          {done ? (
            <div className="flex flex-col items-center gap-3 py-8 text-center">
              <SuccessCheck />
              <h1 className="text-heading font-semibold">{t('welcome.doneTitle')}</h1>
              <output className="text-sm text-muted-foreground">{t('welcome.doneBody')}</output>
            </div>
          ) : (
            <>
              <div className="flex flex-col gap-1">
                <h1 className="text-title font-semibold tracking-tight">{t('welcome.title')}</h1>
                <p className="text-sm text-muted-foreground">{t('welcome.body')}</p>
              </div>
              <Stepper
                label={t('welcome.stepsLabel')}
                current={index}
                steps={STEPS.map((id) => ({ id, label: t(`welcome.steps.${id}`) }))}
              />
              <ProgressBar
                value={index + 1}
                max={STEPS.length}
                label={t('welcome.progress')}
                valueText={t('patterns.stepOf', { current: index + 1, total: STEPS.length })}
              />
              <FadeIn key={step} className="flex flex-col gap-1">
                <h2 className="text-subheading font-semibold">{t(`welcome.titles.${step}`)}</h2>
                <p className="text-small text-muted-foreground">{t(`welcome.hints.${step}`)}</p>
              </FadeIn>
              <LearningProfileForm
                initial={state.user.learning}
                submitLabel={t('welcome.save')}
                step={step}
                onSaved={() => {
                  setDone(true);
                  setTimeout(goHome, DONE_MS);
                }}
                renderActions={({ submitting, validate }) => (
                  <div className="flex flex-wrap items-center gap-2 border-t pt-4">
                    <Button type="button" variant="ghost" onClick={goHome}>
                      {t('welcome.skip')}
                    </Button>
                    <span className="flex-1" />
                    {index > 0 ? (
                      <Button type="button" variant="outline" onClick={() => setIndex(index - 1)}>
                        <ArrowLeftIcon aria-hidden />
                        {t('welcome.back')}
                      </Button>
                    ) : null}
                    {last ? (
                      <Button key="save" type="submit" variant="brand" disabled={submitting}>
                        {t('welcome.save')}
                      </Button>
                    ) : (
                      <Button
                        key="continue"
                        type="button"
                        variant="brand"
                        onClick={() =>
                          void validate().then((ok) => {
                            if (ok) setIndex(index + 1);
                          })
                        }
                      >
                        {t('welcome.continue')}
                        <ArrowRightIcon aria-hidden />
                      </Button>
                    )}
                  </div>
                )}
              />
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
