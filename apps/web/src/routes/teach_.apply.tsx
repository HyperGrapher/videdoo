import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { AppFrame } from '~/components/app-frame';
import { ApplyWizard } from '~/components/apply-wizard';
import { RouterLink } from '~/components/router-link';

// "teach_" keeps this page out of the /teach layout (which is for accounts that already teach).
export const Route = createFileRoute('/teach_/apply')({ component: Apply });

function StatusCard({
  title,
  children,
  testId,
}: {
  title: string;
  children: React.ReactNode;
  testId: string;
}) {
  return (
    <Card data-testid={testId}>
      <CardHeader>
        <CardTitle>
          <h1>{title}</h1>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col items-start gap-3 text-sm">{children}</CardContent>
    </Card>
  );
}

function ApplyContent() {
  const { t } = useTranslation('common');
  const mine = useQuery(api.teacherApplications.mine);
  const [editing, setEditing] = useState(false);

  if (mine === undefined) {
    return <output className="text-muted-foreground">{t('auth.loading')}</output>;
  }
  const application = mine.application;

  if (mine.isTeacher || application?.status === 'approved') {
    return (
      <StatusCard title={t('apply.status.approvedTitle')} testId="apply-approved">
        <p className="text-muted-foreground">{t('apply.status.approvedBody')}</p>
        <RouterLink href="/teach/pricing" className={buttonVariants()}>
          {t('apply.status.setPrices')}
        </RouterLink>
      </StatusCard>
    );
  }
  if (application?.status === 'submitted') {
    return (
      <StatusCard title={t('apply.status.submittedTitle')} testId="apply-submitted">
        <p className="text-muted-foreground">{t('apply.status.submittedBody')}</p>
      </StatusCard>
    );
  }
  if (application?.status === 'rejected' && !editing) {
    return (
      <StatusCard title={t('apply.status.rejectedTitle')} testId="apply-rejected">
        <p className="text-muted-foreground">{t('apply.status.rejectedBody')}</p>
        <blockquote className="rounded-lg border bg-muted p-3 whitespace-pre-line">
          {application.reviewNote}
        </blockquote>
        <Button onClick={() => setEditing(true)}>{t('apply.status.edit')}</Button>
      </StatusCard>
    );
  }
  return (
    <>
      <p className="text-sm text-muted-foreground">{t('apply.intro')}</p>
      <ApplyWizard draft={application} />
    </>
  );
}

function Apply() {
  return (
    <AppFrame area="student">
      {() => (
        <div className="flex flex-col gap-4">
          <ApplyContent />
        </div>
      )}
    </AppFrame>
  );
}
