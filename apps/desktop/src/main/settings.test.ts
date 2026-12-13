import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { HIDDEN_ARG, SettingsStore, applyLoginItem } from './settings';

let dir: string;
beforeEach(async () => {
  dir = await mkdtemp(join(tmpdir(), 'videdoo-settings-'));
});
afterEach(async () => {
  await rm(dir, { recursive: true, force: true });
});

describe('SettingsStore', () => {
  it('starts with the defaults, saves changes and loads them again', async () => {
    const file = join(dir, 'a', 'settings.json');
    const store = new SettingsStore(file);
    expect(await store.load()).toEqual({ startAtLogin: true, lessonReminders: true });
    expect(await store.update({ lessonReminders: false })).toEqual({
      startAtLogin: true,
      lessonReminders: false,
    });
    expect(JSON.parse(await readFile(file, 'utf8'))).toEqual({
      startAtLogin: true,
      lessonReminders: false,
    });
    const again = new SettingsStore(file);
    expect((await again.load()).lessonReminders).toBe(false);
  });

  it('fills in missing keys and ignores a damaged or invalid file', async () => {
    const file = join(dir, 'settings.json');
    await writeFile(file, JSON.stringify({ startAtLogin: false }));
    expect(await new SettingsStore(file).load()).toEqual({
      startAtLogin: false,
      lessonReminders: true,
    });
    await writeFile(file, '{not json');
    expect((await new SettingsStore(file).load()).startAtLogin).toBe(true);
    await writeFile(file, JSON.stringify({ startAtLogin: 'yes' }));
    expect((await new SettingsStore(file).load()).startAtLogin).toBe(true);
  });

  it('refuses a value of the wrong type', async () => {
    const store = new SettingsStore(join(dir, 'settings.json'));
    await expect(store.update({ startAtLogin: 'yes' as unknown as boolean })).rejects.toThrow();
  });
});

describe('applyLoginItem', () => {
  it('registers the packaged app to start hidden, or removes it', () => {
    const app = { isPackaged: true, setLoginItemSettings: vi.fn() };
    expect(applyLoginItem(app, { startAtLogin: true, lessonReminders: true })).toBe(true);
    expect(app.setLoginItemSettings).toHaveBeenCalledWith({
      openAtLogin: true,
      args: [HIDDEN_ARG],
    });
    applyLoginItem(app, { startAtLogin: false, lessonReminders: true });
    expect(app.setLoginItemSettings).toHaveBeenLastCalledWith({
      openAtLogin: false,
      args: [HIDDEN_ARG],
    });
  });

  it('does not touch the system in development', () => {
    const app = { isPackaged: false, setLoginItemSettings: vi.fn() };
    expect(applyLoginItem(app, { startAtLogin: true, lessonReminders: true })).toBe(false);
    expect(app.setLoginItemSettings).not.toHaveBeenCalled();
  });
});
