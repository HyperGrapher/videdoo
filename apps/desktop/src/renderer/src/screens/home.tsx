import { api } from '@videdoo/backend/api';
import { useQuery } from 'convex/react';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { DEFAULT_CALL_POLICY } from '@videdoo/shared';
import type { DesktopSettings, UpcomingLesson, UpdateStatus } from '@videdoo/shared/desktop-bridge';
import { Logo } from '@videdoo/ui/app-shell';
import { Badge } from '@videdoo/ui/components/ui/badge';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { Checkbox } from '@videdoo/ui/components/ui/checkbox';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { bridge, WEB_ORIGIN } from '../lib/bridge';
import { useShell } from '../lib/shell-store';
import { UploadsSection } from './uploads';
import { useNow } from '../lib/use-now';

const MINUTE = 60_000;
/** The tray reminds of lessons in the next two days; the home screen shows the next two weeks. */
const REMINDER_HORIZON_MS = 48 * 60 * MINUTE;
const LIST_HORIZON_MS = 14 * 24 * 60 * MINUTE;

type Lesson = NonNullable<ReturnType<typeof useTeaching>>[number];

function useTeaching() {
  return useQuery(api.lessons.listTeaching);
}

/** The teacher's start page: the next lessons, "Start lesson", links to the website, settings. */
export function HomeScreen({ timeZone }: { timeZone: string }) {
  const { t, i18n } = useTranslation('common');
  const lessons = useTeaching();
  const now = useNow();
  const openStudio = useShell((state) => state.openStudio);

  const upcoming = useMemo(
    () =>
      (lessons ?? [])
        .filter(
          (lesson) =>
            (lesson.status === 'confirmed' || lesson.status === 'live') &&
            lesson.endsAt + DEFAULT_CALL_POLICY.endGraceMin * MINUTE > now &&
            lesson.startsAt < now + LIST_HORIZON_MS,
        )
        .sort((a, b) => a.startsAt - b.startsAt),
    [lessons, now],
  );

  const studentNames = useMemo(
    () => new Map((lessons ?? []).map((lesson) => [lesson._id as string, lesson.studentName])),
    [lessons],
  );

  // The tray and the reminders live in the main process; it needs the list whenever it changes.
  useEffect(() => {
    const soon: UpcomingLesson[] = upcoming
      .filter((lesson) => lesson.startsAt < Date.now() + REMINDER_HORIZON_MS)
      .slice(0, 50)
      .map((lesson) => ({
        lessonId: lesson._id,
        studentName: lesson.studentName,
        startsAt: lesson.startsAt,
        endsAt: lesson.endsAt,
      }));
    bridge.lessons.setUpcoming(soon);
  }, [upcoming]);

  // A reminder notification was clicked: go straight to that lesson's studio.
  useEffect(
    () =>
      bridge.lessons.onOpen((lessonId) => {
        const lesson = upcoming.find((entry) => entry._id === lessonId);
        if (lesson && isOpen(lesson, Date.now())) openStudio(lesson._id);
      }),
    [upcoming, openStudio],
  );

  const dayFormat = useMemo(
    () =>
      new Intl.DateTimeFormat(i18n.language, {
        weekday: 'long',
        day: 'numeric',
        month: 'long',
        timeZone,
      }),
    [i18n.language, timeZone],
  );
  const timeFormat = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { hour: '2-digit', minute: '2-digit', timeZone }),
    [i18n.language, timeZone],
  );
  const dayKey = (ms: number) => new Intl.DateTimeFormat('en-CA', { timeZone }).format(ms);
  const today = upcoming.filter((lesson) => dayKey(lesson.startsAt) === dayKey(now));
  const later = upcoming.filter((lesson) => dayKey(lesson.startsAt) !== dayKey(now));

  const renderLesson = (lesson: Lesson) => {
    const open = isOpen(lesson, now);
    return (
      <li key={lesson._id} data-testid="home-lesson">
        <Card>
          <CardContent className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-col gap-1">
              <h3 className="font-medium">
                {t('desktop.home.with', { name: lesson.studentName })}
              </h3>
              <p className="text-sm text-muted-foreground">
                {dayFormat.format(lesson.startsAt)}, {timeFormat.format(lesson.startsAt)} to{' '}
                {timeFormat.format(lesson.endsAt)}
              </p>
              {!open ? (
                <p className="text-xs text-muted-foreground">
                  {t('desktop.home.opens', {
                    time: timeFormat.format(
                      lesson.startsAt - DEFAULT_CALL_POLICY.roomOpenMin * MINUTE,
                    ),
                  })}
                </p>
              ) : null}
            </div>
            <Button
              disabled={!open}
              variant={open ? 'default' : 'outline'}
              onClick={() => openStudio(lesson._id)}
            >
              {lesson.status === 'live' ? t('desktop.home.open') : t('desktop.home.start')}
            </Button>
          </CardContent>
        </Card>
      </li>
    );
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b bg-card px-4">
        <Logo />
        <Button variant="outline" size="sm" onClick={() => void bridge.auth.signOut()}>
          {t('desktop.home.signOut')}
        </Button>
      </header>
      <main className="mx-auto flex max-w-[720px] flex-col gap-6 px-4 py-6">
        <UpdateBanner />
        <h1 className="text-2xl font-semibold tracking-tight">{t('desktop.home.title')}</h1>

        <UploadsSection names={studentNames} timeZone={timeZone} />

        {lessons === undefined ? (
          <output className="text-sm text-muted-foreground">{t('desktop.loading')}</output>
        ) : upcoming.length === 0 ? (
          <Card data-testid="home-empty">
            <CardContent className="flex flex-col gap-1">
              <p className="font-medium">{t('desktop.home.empty')}</p>
              <p className="text-sm text-muted-foreground">{t('desktop.home.emptyHint')}</p>
            </CardContent>
          </Card>
        ) : (
          <>
            {today.length > 0 ? (
              <section aria-labelledby="home-today" className="flex flex-col gap-3">
                <h2 id="home-today" className="flex items-center gap-2 text-lg font-medium">
                  {t('desktop.home.today')} <Badge variant="secondary">{today.length}</Badge>
                </h2>
                <ul className="flex flex-col gap-3">{today.map(renderLesson)}</ul>
              </section>
            ) : null}
            {later.length > 0 ? (
              <section aria-labelledby="home-later" className="flex flex-col gap-3">
                <h2 id="home-later" className="text-lg font-medium">
                  {t('desktop.home.upcoming')}
                </h2>
                <ul className="flex flex-col gap-3">{later.map(renderLesson)}</ul>
              </section>
            ) : null}
          </>
        )}

        <WebLinks />
        <SettingsCard />
      </main>
    </div>
  );
}

function isOpen(lesson: Lesson, now: number): boolean {
  return (
    now >= lesson.startsAt - DEFAULT_CALL_POLICY.roomOpenMin * MINUTE &&
    now < lesson.endsAt + DEFAULT_CALL_POLICY.endGraceMin * MINUTE
  );
}

const WEB_PAGES = [
  ['profile', '/teach'],
  ['availability', '/teach/availability'],
  ['prices', '/teach/pricing'],
  ['lessons', '/teach/lessons'],
  ['messages', '/teach/messages'],
] as const;

/** Everything except the studio lives on the website; these open it in the system browser. */
function WebLinks() {
  const { t } = useTranslation('common');
  return (
    <section aria-labelledby="home-web" className="flex flex-col gap-3">
      <h2 id="home-web" className="text-lg font-medium">
        {t('desktop.home.manage')}
      </h2>
      <ul className="flex flex-wrap gap-2">
        {WEB_PAGES.map(([key, path]) => (
          <li key={key}>
            <Button
              variant="outline"
              onClick={() => void bridge.openExternal(`${WEB_ORIGIN}${path}`)}
            >
              {t(`desktop.web.${key}`)}
            </Button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function SettingsCard() {
  const { t } = useTranslation('common');
  const [settings, setSettings] = useState<DesktopSettings | null>(null);
  useEffect(() => {
    let cancelled = false;
    void bridge.settings.get().then((value) => !cancelled && setSettings(value));
    return () => {
      cancelled = true;
    };
  }, []);
  const change = (patch: Partial<DesktopSettings>) =>
    void bridge.settings.set(patch).then(setSettings);
  return (
    <Card>
      <CardHeader>
        <CardTitle>
          <h2 className="text-lg font-medium">{t('desktop.settings.title')}</h2>
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-col gap-3">
        {settings ? (
          <>
            <Field orientation="horizontal">
              <Checkbox
                id="start-at-login"
                checked={settings.startAtLogin}
                onCheckedChange={(value) => change({ startAtLogin: value === true })}
              />
              <FieldLabel htmlFor="start-at-login">{t('desktop.settings.startAtLogin')}</FieldLabel>
            </Field>
            <Field orientation="horizontal">
              <Checkbox
                id="lesson-reminders"
                checked={settings.lessonReminders}
                onCheckedChange={(value) => change({ lessonReminders: value === true })}
              />
              <FieldLabel htmlFor="lesson-reminders">
                {t('desktop.settings.lessonReminders')}
              </FieldLabel>
            </Field>
          </>
        ) : null}
      </CardContent>
    </Card>
  );
}

/** What the updater is doing, and a button once an update is ready (never offered in a lesson). */
function UpdateBanner() {
  const { t } = useTranslation('common');
  const [status, setStatus] = useState<UpdateStatus>({ state: 'idle' });
  useEffect(() => {
    let cancelled = false;
    void bridge.updates.status().then((value) => !cancelled && setStatus(value));
    const off = bridge.updates.onChange(setStatus);
    return () => {
      cancelled = true;
      off();
    };
  }, []);
  if (status.state === 'idle') return null;
  if (status.state === 'checking') return null;
  return (
    <div
      data-testid="update-banner"
      className="flex flex-wrap items-center justify-between gap-2 rounded-lg border bg-card px-4 py-3 text-sm"
    >
      {status.state === 'downloading' ? (
        <output>
          {t('desktop.update.downloading', { version: status.version, percent: status.percent })}
        </output>
      ) : status.state === 'ready' ? (
        <>
          <output>{t('desktop.update.ready', { version: status.version })}</output>
          <Button size="sm" onClick={() => void bridge.updates.install()}>
            {t('desktop.update.install')}
          </Button>
        </>
      ) : (
        <output>{t('desktop.update.error')}</output>
      )}
    </div>
  );
}
