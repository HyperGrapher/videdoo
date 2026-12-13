import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { useRouter } from '@tanstack/react-router';
import {
  ArrowLeftRightIcon,
  ChevronRightIcon,
  ClipboardListIcon,
  GraduationCapIcon,
  ShieldIcon,
  type LucideIcon,
} from 'lucide-react';
import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { useTranslation } from 'react-i18next';
import type { Role } from '@videdoo/shared';
import { DropdownMenuItem } from '@videdoo/ui/components/ui/dropdown-menu';
import { toast } from '@videdoo/ui/components/ui/toast';
import { cn } from '@videdoo/ui/lib/utils';
import {
  APPROVED_SHOWN_KEY,
  markSwitchIntent,
  modeChange,
  modeRows,
  peekSwitchIntent,
  readLastMode,
  takeSwitchIntent,
  writeLastMode,
  type Mode,
  type ModeRow,
} from '~/lib/mode';
import { RouterLink } from './router-link';

const HOUR_MS = 60 * 60 * 1000;

const MINUTE_MS = 60_000;

function subscribeMinute(onChange: () => void) {
  const timer = window.setInterval(onChange, MINUTE_MS);
  return () => window.clearInterval(timer);
}

/** The current time to the minute (for "a lesson within the next hour"); null on the server. */
function useMinuteClock(): number | null {
  return useSyncExternalStore(
    subscribeMinute,
    () => Math.floor(Date.now() / MINUTE_MS) * MINUTE_MS,
    () => null,
  );
}

export interface OtherModeDot {
  /** What the dot means, for screen readers. Undefined: no dot. */
  label?: string;
}

/**
 * The dot on the switch (spec §7.2, prompt item 6): in learning mode, requests waiting in teaching;
 * in teaching mode, a lesson as a student within the next hour. Existing queries only.
 */
export function useOtherModeDot(mode: Mode, roles: readonly Role[]): OtherModeDot {
  const { t } = useTranslation('common');
  const isTeacher = roles.includes('teacher');
  const teaching = useQuery(
    api.lessons.listTeaching,
    isTeacher && mode !== 'teacher' ? {} : 'skip',
  );
  const learning = useQuery(api.lessons.listMine, isTeacher && mode === 'teacher' ? {} : 'skip');
  const now = useMinuteClock();
  if (!isTeacher) return {};
  if (mode !== 'teacher') {
    const count = teaching?.filter((lesson) => lesson.status === 'requested').length ?? 0;
    return count > 0 ? { label: t('mode.requestsWaiting', { count }) } : {};
  }
  if (now === null) return {};
  const soon = learning?.some(
    (lesson) =>
      lesson.status === 'confirmed' && lesson.startsAt - now < HOUR_MS && lesson.endsAt > now,
  );
  return soon ? { label: t('mode.lessonSoon') } : {};
}

function Dot({ label, className }: { label?: string; className?: string }) {
  if (!label) return null;
  return (
    <>
      <span
        aria-hidden="true"
        data-testid="mode-dot"
        className={cn('size-2 shrink-0 rounded-full bg-brand ring-2 ring-card', className)}
      />
      <span className="sr-only">, {label}</span>
    </>
  );
}

const rowIcons: Record<ModeRow['id'], LucideIcon> = {
  'switch-teaching': ArrowLeftRightIcon,
  'switch-learning': ArrowLeftRightIcon,
  'become-teacher': GraduationCapIcon,
  application: ClipboardListIcon,
  admin: ShieldIcon,
};

/** Navigates to the other mode, telling the new page that the person chose it. */
function onSwitch(row: ModeRow) {
  return () => {
    if (row.to) markSwitchIntent(row.to);
  };
}

/** Top-bar pill, from 1024 px, for teachers only (spec §7.2). */
export function ModePill({ mode, dot }: { mode: Mode; dot: OtherModeDot }) {
  const { t } = useTranslation('common');
  if (mode === 'admin') return null;
  const to = mode === 'teacher' ? 'student' : 'teacher';
  const href = to === 'teacher' ? '/teach' : '/app';
  return (
    <RouterLink
      href={href}
      onClick={() => markSwitchIntent(to)}
      data-testid="mode-pill"
      className="relative inline-flex h-10 items-center gap-2 rounded-full border border-border bg-card px-3.5 text-sm font-medium outline-none transition-[background-color,transform] duration-fast hover:bg-muted active:scale-[0.97] focus-visible:ring-3 focus-visible:ring-ring/50"
    >
      <ArrowLeftRightIcon
        aria-hidden="true"
        className="size-4 text-brand-emphasis"
        strokeWidth={1.75}
      />
      {to === 'teacher' ? t('mode.switchToTeaching') : t('mode.switchToLearning')}
      <Dot label={dot.label} className="absolute top-1 right-1" />
    </RouterLink>
  );
}

/** The mode rows of the account menu (spec §6.2 item 2). */
export function ModeMenuRows({
  mode,
  roles,
  applicationStatus,
  dot,
}: {
  mode: Mode;
  roles: readonly Role[];
  applicationStatus: Parameters<typeof modeRows>[2];
  dot: OtherModeDot;
}) {
  const { t } = useTranslation('common');
  return modeRows(mode, roles, applicationStatus).map((row) => {
    const Icon = rowIcons[row.id];
    return (
      <DropdownMenuItem
        key={row.id}
        render={<RouterLink href={row.href} onClick={onSwitch(row)} />}
        nativeButton={false}
        data-testid={`mode-row-${row.id}`}
        className="items-start py-2"
      >
        <Icon aria-hidden="true" className="mt-0.5 text-brand-emphasis" />
        <span className="flex min-w-0 flex-1 flex-col">
          <span className="font-medium">{t(row.labelKey)}</span>
          {row.descriptionKey ? (
            <span className="text-small text-muted-foreground">{t(row.descriptionKey)}</span>
          ) : null}
        </span>
        {row.to ? <Dot label={dot.label} className="mt-1.5" /> : null}
      </DropdownMenuItem>
    );
  });
}

/** The phone Menu sheet's mode card: the first row as a large card, the others as links. */
export function ModeMenuCard({
  mode,
  roles,
  applicationStatus,
  dot,
}: {
  mode: Mode;
  roles: readonly Role[];
  applicationStatus: Parameters<typeof modeRows>[2];
  dot: OtherModeDot;
}) {
  const { t } = useTranslation('common');
  const rows = modeRows(mode, roles, applicationStatus);
  if (rows.length === 0) return null;
  return (
    <div className="flex flex-col gap-2">
      {rows.map((row, index) => {
        const Icon = rowIcons[row.id];
        return (
          <RouterLink
            key={row.id}
            href={row.href}
            onClick={onSwitch(row)}
            data-testid={`mode-card-${row.id}`}
            className={cn(
              'flex items-center gap-3 rounded-2xl p-3 shadow-xs ring-1 outline-none transition-transform duration-fast active:scale-[0.98] focus-visible:ring-3 focus-visible:ring-ring/50',
              index === 0
                ? 'bg-brand-soft text-brand-soft-foreground ring-transparent'
                : 'bg-card ring-border',
            )}
          >
            <span
              className={cn(
                'flex size-10 shrink-0 items-center justify-center rounded-full',
                index === 0 ? 'bg-card text-brand-emphasis' : 'bg-muted text-brand-emphasis',
              )}
            >
              <Icon aria-hidden="true" className="size-5" strokeWidth={1.75} />
            </span>
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="text-subheading">{t(row.labelKey)}</span>
              {row.descriptionKey ? (
                <span className="text-small opacity-90">{t(row.descriptionKey)}</span>
              ) : null}
            </span>
            {row.to ? <Dot label={dot.label} /> : null}
            <ChevronRightIcon aria-hidden="true" className="size-5 opacity-70" />
          </RouterLink>
        );
      })}
    </div>
  );
}

/**
 * Remembers the mode of /app and /teach pages (decision D3) and makes a mode change visible:
 * a toast ("You're in teaching mode" after the switch, "Switched to teaching" after a link from
 * the other mode). Returns true once the mode has just changed, for the tab cross-fade.
 */
export function useModeMemory(mode: Mode, remember: boolean): boolean {
  const { t } = useTranslation('common');
  // Read once, on the first render: the frame only renders in the browser (after sign-in).
  const [change] = useState(() =>
    remember && mode !== 'admin' ? modeChange(readLastMode(), mode, peekSwitchIntent()) : null,
  );
  const done = useRef(false);
  useEffect(() => {
    if (!remember || mode === 'admin' || done.current) return;
    done.current = true;
    takeSwitchIntent();
    writeLastMode(mode);
    if (!change) return;
    const teaching = mode === 'teacher';
    toast({
      id: 'mode-change',
      title:
        change === 'entered'
          ? t(teaching ? 'mode.enteredTeaching' : 'mode.enteredLearning')
          : t(teaching ? 'mode.switchedTeaching' : 'mode.switchedLearning'),
    });
  }, [mode, remember, change, t]);
  return change !== null;
}

/**
 * Once per device, after the application is approved: a toast in learning mode pointing to
 * teaching mode (spec §7.3). Not shown to someone who has already used teaching mode.
 */
export function useApprovedToast(mode: Mode, roles: readonly Role[]) {
  const { t } = useTranslation('common');
  const router = useRouter();
  const eligible = mode === 'student' && roles.includes('teacher');
  const application = useQuery(api.teacherApplications.mine, eligible ? {} : 'skip');
  const status = application?.application?.status;
  useEffect(() => {
    if (!eligible || status !== 'approved') return;
    try {
      if (localStorage.getItem(APPROVED_SHOWN_KEY) || readLastMode() === 'teacher') return;
      localStorage.setItem(APPROVED_SHOWN_KEY, '1');
    } catch {
      return;
    }
    toast({
      id: 'approved',
      title: t('mode.approvedTitle'),
      description: t('mode.approvedBody'),
      timeout: 10_000,
      action: {
        label: t('mode.switchToTeaching'),
        onClick: () => {
          markSwitchIntent('teacher');
          void router.navigate({ href: '/teach' });
        },
      },
    });
  }, [eligible, status, t, router]);
}
