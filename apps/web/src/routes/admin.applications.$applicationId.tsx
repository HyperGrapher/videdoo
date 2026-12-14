import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useMutation, useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Field, FieldDescription, FieldLabel } from '@videdoo/ui/components/ui/field';
import { Textarea } from '@videdoo/ui/components/ui/textarea';
import { PageHeader } from '@videdoo/ui/patterns';
import { RouterLink } from '~/components/router-link';
import { TeacherPhoto } from '~/components/teacher-card';
import { useLanguageNames } from '~/lib/language-names';
import { useMoney } from '~/lib/use-money';

export const Route = createFileRoute('/admin/applications/$applicationId')({
  staticData: { layout: 'wide' },
  component: Application,
});

function Application() {
  const { t } = useTranslation('common');
  const { applicationId } = Route.useParams();
  const application = useQuery(api.adminApplications.get, { applicationId });
  const approve = useMutation(api.adminApplications.approve);
  const reject = useMutation(api.adminApplications.reject);
  const names = useLanguageNames();
  const money = useMoney();
  const [rejecting, setRejecting] = useState(false);
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);

  const back = (
    <RouterLink
      href="/admin/applications"
      className="text-sm text-brand-soft-foreground underline underline-offset-4"
    >
      {t('adminApps.back')}
    </RouterLink>
  );

  if (application === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  if (application === null) {
    return (
      <>
        <p data-testid="application-not-found">{t('adminApps.notFound')}</p>
        {back}
      </>
    );
  }

  const id = application._id;
  const level = (code: string) => t(`apply.levels.${code}`);
  const languages = (items: { code: string; level: string }[]) =>
    items.map((l) => `${names(l.code)} (${level(l.level)})`).join(', ') || '—';

  async function run(action: () => Promise<unknown>) {
    setBusy(true);
    setFailed(false);
    try {
      await action();
      setRejecting(false);
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {back}
      <PageHeader title={application.displayName} />
      <p className="text-sm text-muted-foreground" data-testid="application-status">
        {t('adminApps.status')}: {t(`adminApps.statuses.${application.status}`)}
        {application.reviewedAt
          ? ` · ${t('adminApps.reviewedAt', { date: money.dateTime(application.reviewedAt) })}`
          : ''}
        {application.reviewedByName
          ? ` · ${t('adminApps.reviewedBy', { name: application.reviewedByName })}`
          : ''}
      </p>

      <Card>
        <CardContent className="flex flex-col gap-4 sm:flex-row">
          <TeacherPhoto
            url={application.photoUrl}
            name={application.displayName}
            className="size-32 shrink-0 rounded-xl"
          />
          <dl className="grid flex-1 gap-x-4 gap-y-2 text-sm sm:grid-cols-[10rem_1fr]">
            <dt className="font-medium">{t('adminApps.email')}</dt>
            <dd>{application.email}</dd>
            <dt className="font-medium">{t('adminApps.type')}</dt>
            <dd>{application.type ? t(`teachers.types.${application.type}`) : '—'}</dd>
            <dt className="font-medium">{t('adminApps.teaches')}</dt>
            <dd>{languages(application.teachingLanguages)}</dd>
            <dt className="font-medium">{t('adminApps.speaks')}</dt>
            <dd>{languages(application.spokenLanguages)}</dd>
            <dt className="font-medium">{t('adminApps.specialties')}</dt>
            <dd>{application.specialties.map((s) => t(`teachers.specialties.${s}`)).join(', ')}</dd>
            <dt className="font-medium">{t('adminApps.headline')}</dt>
            <dd>{application.headline}</dd>
            <dt className="font-medium">{t('adminApps.about')}</dt>
            <dd className="whitespace-pre-line">{application.about}</dd>
          </dl>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('adminApps.video')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {application.introVideoUrl ? (
            // oxlint-disable-next-line jsx-a11y/media-has-caption -- uploaded intro video; captions are not collected yet (docs/progress/M3.md)
            <video
              controls
              preload="metadata"
              src={application.introVideoUrl}
              aria-label={t('adminApps.video')}
              className="w-full max-w-xl rounded-lg bg-muted"
            />
          ) : (
            '—'
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>
            <h2>{t('adminApps.credentials')}</h2>
          </CardTitle>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 text-sm">
          {application.credentials.length === 0 ? (
            <p>{t('adminApps.noCredentials')}</p>
          ) : (
            <>
              <p className="text-muted-foreground">{t('adminApps.credentialsHint')}</p>
              <ul className="flex flex-col gap-1" data-testid="application-credentials">
                {application.credentials.map((credential) => (
                  <li key={credential.name}>
                    {credential.url ? (
                      <a
                        href={credential.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-brand-soft-foreground underline underline-offset-4"
                      >
                        {credential.name}
                      </a>
                    ) : (
                      credential.name
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
        </CardContent>
      </Card>

      {application.reviewNote ? (
        <Card>
          <CardHeader>
            <CardTitle>
              <h2>{t('adminApps.reviewNote')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="text-sm whitespace-pre-line">
            {application.reviewNote}
          </CardContent>
        </Card>
      ) : null}

      {application.status === 'submitted' ? (
        <Card>
          <CardContent className="flex flex-col gap-4">
            {rejecting ? (
              <form
                className="flex flex-col gap-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (!reason.trim()) return;
                  void run(() => reject({ applicationId: id, reason }));
                }}
              >
                <Field>
                  <FieldLabel htmlFor="reject-reason">{t('adminApps.reasonLabel')}</FieldLabel>
                  <Textarea
                    id="reject-reason"
                    rows={4}
                    required
                    maxLength={1000}
                    value={reason}
                    onChange={(event) => setReason(event.target.value)}
                  />
                  <FieldDescription>{t('adminApps.reasonHint')}</FieldDescription>
                </Field>
                <div className="flex gap-2">
                  <Button type="submit" variant="destructive" disabled={busy || !reason.trim()}>
                    {busy ? t('adminApps.working') : t('adminApps.sendRejection')}
                  </Button>
                  <Button type="button" variant="outline" onClick={() => setRejecting(false)}>
                    {t('adminApps.cancel')}
                  </Button>
                </div>
              </form>
            ) : (
              <div className="flex gap-2">
                <Button
                  disabled={busy}
                  onClick={() => void run(() => approve({ applicationId: id }))}
                >
                  {busy ? t('adminApps.working') : t('adminApps.approve')}
                </Button>
                <Button variant="outline" disabled={busy} onClick={() => setRejecting(true)}>
                  {t('adminApps.reject')}
                </Button>
              </div>
            )}
            {failed ? (
              <p role="alert" className="text-sm text-destructive">
                {t('adminApps.failed')}
              </p>
            ) : null}
          </CardContent>
        </Card>
      ) : null}
    </>
  );
}
