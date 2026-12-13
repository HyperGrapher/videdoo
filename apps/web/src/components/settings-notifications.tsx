import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';

/** E-mails on or off (in-app notifications always stay on). */
export function EmailNotificationsCard({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation('common');
  const updateSettings = useMutation(api.users.updateSettings);
  const [failed, setFailed] = useState(false);
  return (
    <Card data-testid="email-card">
      <CardHeader>
        <CardTitle>
          <h2>{t('settings.email.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-2">
        <Field orientation="horizontal">
          <Checkbox
            id="email-notifications"
            checked={enabled}
            onCheckedChange={(checked) => {
              setFailed(false);
              updateSettings({ emailNotifications: checked }).catch(() => setFailed(true));
            }}
          />
          <FieldLabel htmlFor="email-notifications">{t('settings.email.label')}</FieldLabel>
        </Field>
        <p className="text-sm text-muted-foreground">{t('settings.email.body')}</p>
        {failed ? (
          <p role="alert" className="text-sm text-destructive">
            {t('settings.saveFailed')}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** The private calendar feed address with Copy, add-to-calendar links and Reset (decision G3). */
export function CalendarFeedCard() {
  const { t } = useTranslation('common');
  const info = useQuery(api.calendar.feedInfo);
  const reset = useMutation(api.calendar.resetFeedToken);
  const [status, setStatus] = useState<'idle' | 'copied' | 'reset' | 'failed'>('idle');
  const url = info?.url ?? '';

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(url);
      setStatus('copied');
    } catch {
      setStatus('failed');
    }
  };
  const webcal = url.replace(/^https?:/, 'webcal:');
  const google = `https://calendar.google.com/calendar/r?cid=${encodeURIComponent(webcal)}`;
  const outlook = `https://outlook.live.com/calendar/0/addfromweb?url=${encodeURIComponent(url)}&name=videdoo`;

  return (
    <Card id="calendar" className="scroll-mt-20" data-testid="calendar-card">
      <CardHeader>
        <CardTitle>
          <h2>{t('settings.calendar.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        <p className="text-sm text-muted-foreground">{t('settings.calendar.body')}</p>
        <Field>
          <FieldLabel htmlFor="calendar-url">{t('settings.calendar.urlLabel')}</FieldLabel>
          <Input id="calendar-url" readOnly value={url} onFocus={(e) => e.currentTarget.select()} />
        </Field>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" disabled={!url} onClick={() => void copy()}>
            {t('settings.calendar.copy')}
          </Button>
          <a
            href={url ? google : undefined}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('settings.calendar.google')}
          </a>
          <a
            href={url ? outlook : undefined}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline' })}
          >
            {t('settings.calendar.outlook')}
          </a>
          <Button
            variant="outline"
            disabled={!url}
            onClick={() =>
              void reset({})
                .then(() => setStatus('reset'))
                .catch(() => setStatus('failed'))
            }
          >
            {t('settings.calendar.reset')}
          </Button>
        </div>
        <p className="text-xs text-muted-foreground">{t('settings.calendar.resetHint')}</p>
        <output className="text-sm" data-testid="calendar-status">
          {status === 'copied' ? t('settings.calendar.copied') : null}
          {status === 'reset' ? t('settings.calendar.resetDone') : null}
          {status === 'failed' ? t('settings.saveFailed') : null}
        </output>
        <p className="text-xs text-muted-foreground">{t('settings.calendar.note')}</p>
      </CardContent>
    </Card>
  );
}
