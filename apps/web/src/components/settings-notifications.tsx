import { api } from '@videdoo/backend/api';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldDescription, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Input } from '@videdoo/ui/components/ui/input';
import { toast } from '@videdoo/ui/components/ui/toast';
import { ConfirmDialog, SectionCard } from '@videdoo/ui/patterns';
import { CopyIcon, ExternalLinkIcon, RotateCcwIcon } from 'lucide-react';

/** E-mails on or off (in-app notifications always stay on). */
export function EmailNotificationsCard({ enabled }: { enabled: boolean }) {
  const { t } = useTranslation('common');
  const updateSettings = useMutation(api.users.updateSettings);
  const [failed, setFailed] = useState(false);
  return (
    <SectionCard title={t('settings.email.title')} contentClassName="gap-2">
      <div data-testid="email-card" className="flex flex-col gap-2">
        <Field orientation="horizontal">
          <Checkbox
            id="email-notifications"
            checked={enabled}
            aria-describedby="email-notifications-body"
            onCheckedChange={(checked) => {
              setFailed(false);
              updateSettings({ emailNotifications: checked })
                .then(() => toast({ title: t('settings.savedToast') }))
                .catch(() => setFailed(true));
            }}
          />
          <FieldLabel htmlFor="email-notifications">{t('settings.email.label')}</FieldLabel>
        </Field>
        <FieldDescription id="email-notifications-body" className="pl-6">
          {t('settings.email.body')}
        </FieldDescription>
        {failed ? (
          <p role="alert" className="text-sm text-destructive">
            {t('settings.saveFailed')}
          </p>
        ) : null}
      </div>
    </SectionCard>
  );
}

/** The private calendar feed address with Copy, add-to-calendar links and Reset (decision G3). */
export function CalendarFeedCard() {
  const { t } = useTranslation('common');
  const info = useQuery(api.calendar.feedInfo);
  const reset = useMutation(api.calendar.resetFeedToken);
  const [status, setStatus] = useState<'idle' | 'copied' | 'reset' | 'failed'>('idle');
  const [confirming, setConfirming] = useState(false);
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
    <SectionCard title={t('settings.calendar.title')} description={t('settings.calendar.body')}>
      <div className="flex flex-col gap-3" data-testid="calendar-card">
        <Field>
          <FieldLabel htmlFor="calendar-url">{t('settings.calendar.urlLabel')}</FieldLabel>
          <div className="flex gap-2">
            <Input
              id="calendar-url"
              readOnly
              value={url}
              className="font-mono text-small"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button variant="outline" disabled={!url} onClick={() => void copy()}>
              <CopyIcon aria-hidden />
              {t('settings.calendar.copy')}
            </Button>
          </div>
        </Field>
        <output
          className="-mt-1 text-small text-muted-foreground empty:hidden"
          data-testid="calendar-status"
        >
          {status === 'copied' ? t('settings.calendar.copied') : null}
          {status === 'reset' ? t('settings.calendar.resetDone') : null}
          {status === 'failed' ? t('settings.saveFailed') : null}
        </output>
        <div className="flex flex-wrap gap-2">
          <a
            href={url ? google : undefined}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <ExternalLinkIcon aria-hidden />
            {t('settings.calendar.google')}
          </a>
          <a
            href={url ? outlook : undefined}
            target="_blank"
            rel="noreferrer"
            className={buttonVariants({ variant: 'outline', size: 'sm' })}
          >
            <ExternalLinkIcon aria-hidden />
            {t('settings.calendar.outlook')}
          </a>
        </div>
        <p className="text-small text-muted-foreground">{t('settings.calendar.note')}</p>
        <div className="flex flex-wrap items-center justify-between gap-2 border-t pt-3">
          <p className="text-small text-muted-foreground">{t('settings.calendar.resetHint')}</p>
          <Button
            variant="ghost"
            size="sm"
            className="text-destructive"
            disabled={!url}
            onClick={() => setConfirming(true)}
          >
            <RotateCcwIcon aria-hidden />
            {t('settings.calendar.reset')}
          </Button>
        </div>
        <ConfirmDialog
          open={confirming}
          onOpenChange={setConfirming}
          title={t('settings.calendar.resetTitle')}
          description={t('settings.calendar.resetHint')}
          confirmLabel={t('settings.calendar.reset')}
          cancelLabel={t('settings.calendar.keep')}
          tone="destructive"
          confirmTestId="calendar-reset-confirm"
          onConfirm={async () => {
            try {
              await reset({});
              setStatus('reset');
            } catch {
              setStatus('failed');
            }
          }}
        />
      </div>
    </SectionCard>
  );
}
