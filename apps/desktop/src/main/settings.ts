import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname } from 'node:path';
import {
  DEFAULT_DESKTOP_SETTINGS,
  desktopSettingsSchema,
  type DesktopSettings,
} from '@videdoo/shared/desktop-bridge';

/** Settings of the app, in a small JSON file in the user's data folder. */
export class SettingsStore {
  private value: DesktopSettings = { ...DEFAULT_DESKTOP_SETTINGS };

  constructor(private readonly file: string) {}

  get current(): DesktopSettings {
    return this.value;
  }

  async load(): Promise<DesktopSettings> {
    try {
      const raw: unknown = JSON.parse(await readFile(this.file, 'utf8'));
      // A file from an older version has fewer keys; the defaults fill them in.
      const parsed = desktopSettingsSchema.safeParse({
        ...DEFAULT_DESKTOP_SETTINGS,
        ...(raw as object),
      });
      if (parsed.success) this.value = parsed.data;
    } catch {
      // No file yet, or it is damaged: the defaults.
    }
    return this.value;
  }

  async update(patch: Partial<DesktopSettings>): Promise<DesktopSettings> {
    const next = desktopSettingsSchema.parse({ ...this.value, ...patch });
    this.value = next;
    await mkdir(dirname(this.file), { recursive: true });
    // Write beside the file and rename, so a crash cannot leave half a file.
    const temp = `${this.file}.tmp`;
    await writeFile(temp, JSON.stringify(next, null, 2));
    await rename(temp, this.file);
    return next;
  }
}

/** The arguments the login item starts the app with: hidden in the tray (plan/06 "Login"). */
export const HIDDEN_ARG = '--hidden';

export interface LoginItemApp {
  isPackaged: boolean;
  setLoginItemSettings(settings: { openAtLogin: boolean; args: string[] }): void;
}

/**
 * Registers or removes "start with Windows". An unpackaged (development) app would register the
 * Electron binary itself, so nothing is changed there.
 */
export function applyLoginItem(app: LoginItemApp, settings: DesktopSettings): boolean {
  if (!app.isPackaged) return false;
  app.setLoginItemSettings({ openAtLogin: settings.startAtLogin, args: [HIDDEN_ARG] });
  return true;
}
