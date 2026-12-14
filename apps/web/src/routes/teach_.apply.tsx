import { api } from '@videdoo/backend/api';
import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { ClockIcon, XCircleIcon } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button, buttonVariants } from '@videdoo/ui/components/ui/button';
import { Card, CardContent } from '@videdoo/ui/components/ui/card';
import { Skeleton } from '@videdoo/ui/components/ui/skeleton';
import { cn } from '@videdoo/ui/lib/utils';
import { FadeIn } from '@videdoo/ui/motion';
import { Loadable, SkeletonCard, SuccessCheck } from '@videdoo/ui/patterns';
import { AppFrame } from '~/components/app-frame';
import { ApplyWizard } from '~/components/apply-wizard';
import { RouterLink } from '~/components/router-link';

// "teach_" keeps this page out of the /teach layout (which is for accounts that already teach).
export const Route = createFileRoute('/teach_/apply')({
  component: Apply,
  staticData: { layout: 'feed' },
});

const toneClass = {
  warning: 'bg-warning-soft text-warning-soft-foreground',
  destructive: 'bg-destructive-soft text-destructive-soft-foreground',
} as const;

/**
 * A status screen (spec §9.10): a centred card with an icon, one paragraph and the next action.
 * Approved shows the success check; the others an icon in their tone.
 */
function StatusScreen({
  title,
  body,
  testId,
  icon: Icon,
  tone,
  children,
}: {
  title: string;
  body: string;
  testId: string;
  icon?: LucideIcon;
  tone?: keyof typeof toneClass;
  children?: React.ReactNode;
}) {
  return (
    <FadeIn>
      <Card data-testid={testId}>
        <CardContent className="flex flex-col items-center gap-3 py-8 text-center">
          {Icon && tone ? (
            <span
              aria-hidden="true"
              className={cn('grid size-16 place-items-center rounded-full', toneClass[tone])}
            >
              <Icon className="size-8" />
            </span>
          ) : (
            <SuccessCheck />
          )}
          <h1 className="text-heading font-semibold tracking-tight">{title}</h1>
          <p className="max-w-md text-sm text-muted-foreground">{body}</p>
          {children}
        </CardContent>
      </Card>
    </FadeIn>
  );
}

function ApplyContent() {
  const mine = useQuery(api.teacherApplications.mine);
  const [editing, setEditing] = useState(false);

  return (
    <Loadable
      loading={mine === undefined}
      skeleton={
        <div className="flex flex-col gap-4">
          <Skeleton className="h-8 w-56" />
          <SkeletonCard rows={5} />
        </div>
      }
    >
      {mine ? <ApplyState mine={mine} editing={editing} onEdit={() => setEditing(true)} /> : null}
    </Loadable>
  );
}

function ApplyState({
  mine,
  editing,
  onEdit,
}: {
  mine: NonNullable<ReturnType<typeof useQuery<typeof api.teacherApplications.mine>>>;
  editing: boolean;
  onEdit: () => void;
}) {
  const { t } = useTranslation('common');
  const application = mine.application;

  if (mine.isTeacher || application?.status === 'approved') {
    return (
      <StatusScreen
        title={t('apply.status.approvedTitle')}
        body={t('apply.status.approvedBody')}
        testId="apply-approved"
      >
        <RouterLink href="/teach/pricing" className={buttonVariants({ variant: 'brand' })}>
          {t('apply.status.setPrices')}
        </RouterLink>
      </StatusScreen>
    );
  }
  if (application?.status === 'submitted') {
    return (
      <StatusScreen
        title={t('apply.status.submittedTitle')}
        body={t('apply.status.submittedBody')}
        testId="apply-submitted"
        icon={ClockIcon}
        tone="warning"
      />
    );
  }
  if (application?.status === 'rejected' && !editing) {
    return (
      <StatusScreen
        title={t('apply.status.rejectedTitle')}
        body={t('apply.status.rejectedBody')}
        testId="apply-rejected"
        icon={XCircleIcon}
        tone="destructive"
      >
        <blockquote className="w-full max-w-md rounded-lg border bg-muted p-3 text-left text-sm whitespace-pre-line">
          {application.reviewNote}
        </blockquote>
        <Button variant="brand" onClick={onEdit}>
          {t('apply.status.edit')}
        </Button>
      </StatusScreen>
    );
  }
  return <ApplyWizard draft={application} />;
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
