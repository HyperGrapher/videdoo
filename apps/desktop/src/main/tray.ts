import type { UpcomingLesson } from '@videdoo/shared/desktop-bridge';

export interface TrayMenuItem {
  label?: string;
  type?: 'separator';
  enabled?: boolean;
  click?: () => void;
}

export interface TrayMenuInput {
  signedIn: boolean;
  next: UpcomingLesson | null;
  /** Recordings being uploaded, if any: how many, how far (0 to 100) and the soonest deadline. */
  uploading?: { count: number; percent: number; dueAt: number | null } | null;
  t(key: string, options?: Record<string, unknown>): string;
  formatTime(utcMs: number): string;
}

export interface TrayActions {
  open(): void;
  signOut(): void;
  quit(): void;
}

/** The tray's menu as plain data (Electron builds the real menu from it), so it can be tested. */
export function buildTrayMenu(input: TrayMenuInput, actions: TrayActions): TrayMenuItem[] {
  const { t } = input;
  const status = !input.signedIn
    ? t('desktop.tray.signedOut')
    : input.next
      ? t('desktop.tray.next', {
          name: input.next.studentName,
          time: input.formatTime(input.next.startsAt),
        })
      : t('desktop.tray.noLesson');
  const uploading = input.uploading
    ? [
        {
          label: input.uploading.dueAt
            ? t('desktop.tray.uploadingDue', {
                count: input.uploading.count,
                percent: input.uploading.percent,
                time: input.formatTime(input.uploading.dueAt),
              })
            : t('desktop.tray.uploading', {
                count: input.uploading.count,
                percent: input.uploading.percent,
              }),
          enabled: false,
        },
      ]
    : [];
  return [
    { label: t('desktop.tray.open'), click: actions.open },
    { label: status, enabled: false },
    ...uploading,
    { type: 'separator' },
    ...(input.signedIn ? [{ label: t('desktop.tray.signOut'), click: actions.signOut }] : []),
    { label: t('desktop.tray.quit'), click: actions.quit },
  ];
}

/** The tooltip over the tray icon: the same status line. */
export function trayTooltip(input: TrayMenuInput): string {
  const lines = buildTrayMenu(input, { open() {}, signOut() {}, quit() {} })
    .filter((entry) => entry.enabled === false)
    .map((entry) => entry.label ?? '');
  return ['videdoo', ...lines].join('\n').trim();
}
