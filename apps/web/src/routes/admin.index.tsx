import { createFileRoute } from '@tanstack/react-router';
import { useQuery } from 'convex/react';
import { api } from '@videdoo/backend/api';
import { useTranslation } from 'react-i18next';
import { RouterLink } from '~/components/router-link';
import { SectionCard, SkeletonStatTile, StatTile } from '@videdoo/ui/patterns';
import { PageHeader } from '@videdoo/ui/patterns';

export const Route = createFileRoute('/admin/')({ component: AdminHome });

const SECTIONS = [
  ['/admin/payouts', 'nav.payouts'],
  ['/admin/lessons', 'nav.lessons'],
  ['/admin/ledger', 'nav.ledger'],
  ['/admin/users', 'nav.users'],
  ['/admin/settings', 'nav.platformSettings'],
  ['/admin/audit', 'nav.audit'],
] as const;

function AdminHome() {
  const { t } = useTranslation('common');
  // The server checks the admin role itself; these queries only succeed for admins.
  const access = useQuery(api.admin.access, {});
  const overview = useQuery(api.admin.overview, {});
  const tiles = overview
    ? ([
        ['applications', '/admin/applications', overview.applications],
        ['payouts', '/admin/payouts', overview.payouts],
        ['issues', '/admin/issues', overview.issues],
        ['reports', '/admin/users?tab=reports', overview.reports],
      ] as const)
    : null;
  return (
    <>
      <PageHeader
        title={t('admin.title')}
        subtitle={
          <>
            {t('admin.body')}
            {access ? (
              <span data-testid="admin-server-check" className="block">
                {t('admin.accessOk', { name: access.displayName })}
              </span>
            ) : null}
          </>
        }
      />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4" data-testid="admin-tiles">
        {tiles
          ? tiles.map(([key, href, count]) => (
              <RouterLink
                key={key}
                href={href}
                className="rounded-xl outline-none focus-visible:ring-3 focus-visible:ring-ring/50"
              >
                <StatTile
                  label={t(`admin.tiles.${key}`)}
                  value={count}
                  sub={
                    count >= overview!.capped
                      ? t('admin.tiles.cappedSub')
                      : t(`admin.tiles.${key}Sub`)
                  }
                  tone={count > 0 ? 'warning' : undefined}
                />
              </RouterLink>
            ))
          : [1, 2, 3, 4].map((n) => <SkeletonStatTile key={n} />)}
      </div>
      <SectionCard title={t('admin.tiles.sections')}>
        <ul className="flex flex-wrap gap-x-4 gap-y-1" data-testid="admin-sections">
          {SECTIONS.map(([href, label]) => (
            <li key={href}>
              <RouterLink href={href} className="text-foreground underline">
                {t(label)}
              </RouterLink>
            </li>
          ))}
        </ul>
      </SectionCard>
    </>
  );
}
