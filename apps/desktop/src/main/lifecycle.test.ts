import { describe, expect, it, vi } from 'vitest';
import { Lifecycle } from './lifecycle';

function setup(confirm = true, upload?: { pending: boolean; confirm: boolean }) {
  const deps = {
    hideWindow: vi.fn(),
    notifyStillRunning: vi.fn(),
    confirmLeaveLesson: vi.fn(async () => confirm),
    hasPendingUpload: vi.fn(() => upload?.pending ?? false),
    confirmLeaveUpload: vi.fn(async () => upload?.confirm ?? true),
    quit: vi.fn(),
  };
  return { life: new Lifecycle(deps), deps };
}
const event = () => ({ preventDefault: vi.fn() });

describe('Lifecycle', () => {
  it('hides the window instead of closing it, and says so only the first time', () => {
    const { life, deps } = setup();
    const first = event();
    life.onWindowClose(first);
    life.onWindowClose(event());
    expect(first.preventDefault).toHaveBeenCalled();
    expect(deps.hideWindow).toHaveBeenCalledTimes(2);
    expect(deps.notifyStillRunning).toHaveBeenCalledTimes(1);
  });

  it('quits at once when no lesson is live', async () => {
    const { life, deps } = setup();
    expect(await life.requestQuit()).toBe(true);
    expect(deps.confirmLeaveLesson).not.toHaveBeenCalled();
    expect(deps.quit).toHaveBeenCalledTimes(1);
  });

  it('asks during a live lesson, and stays when the teacher says no', async () => {
    const { life, deps } = setup(false);
    life.setLessonActive(true);
    expect(await life.requestQuit()).toBe(false);
    expect(deps.quit).not.toHaveBeenCalled();
    // The teacher can still close the window to the tray.
    const e = event();
    life.onWindowClose(e);
    expect(e.preventDefault).toHaveBeenCalled();
  });

  it('quits during a lesson when the teacher agrees, and then lets the window close', async () => {
    const { life, deps } = setup(true);
    life.setLessonActive(true);
    expect(await life.requestQuit()).toBe(true);
    expect(deps.quit).toHaveBeenCalledTimes(1);
    const e = event();
    life.onWindowClose(e);
    expect(e.preventDefault).not.toHaveBeenCalled();
  });

  it('checks a quit that did not come from the tray (before-quit)', async () => {
    const { life, deps } = setup(true);
    life.setLessonActive(true);
    const e = event();
    life.onBeforeQuit(e);
    expect(e.preventDefault).toHaveBeenCalled();
    await vi.waitFor(() => expect(deps.quit).toHaveBeenCalledTimes(1));
    const second = event();
    life.onBeforeQuit(second);
    expect(second.preventDefault).not.toHaveBeenCalled();
  });

  it('lets the next quit and close through after allowQuit', () => {
    const { life: lifecycle, deps } = setup();
    expect(lifecycle.isQuitting).toBe(false);
    lifecycle.allowQuit();
    expect(lifecycle.isQuitting).toBe(true);
    const close = { preventDefault: vi.fn() };
    lifecycle.onWindowClose(close);
    lifecycle.onBeforeQuit(close);
    expect(close.preventDefault).not.toHaveBeenCalled();
    expect(deps.hideWindow).not.toHaveBeenCalled();
  });

  it('asks before quitting while a recording uploads, and stays when the teacher says no', async () => {
    const { life, deps } = setup(true, { pending: true, confirm: false });
    expect(await life.requestQuit()).toBe(false);
    expect(deps.confirmLeaveUpload).toHaveBeenCalledTimes(1);
    expect(deps.quit).not.toHaveBeenCalled();
    expect(life.isQuitting).toBe(false);
  });

  it('quits when the teacher agrees to leave the upload', async () => {
    const { life, deps } = setup(true, { pending: true, confirm: true });
    expect(await life.requestQuit()).toBe(true);
    expect(deps.quit).toHaveBeenCalledTimes(1);
    expect(life.isQuitting).toBe(true);
  });

  it('asks about the lesson first and the upload second, never twice for one quit', async () => {
    const { life, deps } = setup(false, { pending: true, confirm: true });
    life.setLessonActive(true);
    expect(await life.requestQuit()).toBe(false);
    expect(deps.confirmLeaveLesson).toHaveBeenCalledTimes(1);
    expect(deps.confirmLeaveUpload).not.toHaveBeenCalled();
  });

  it('does not ask about an upload when nothing is uploading', async () => {
    const { life, deps } = setup(true, { pending: false, confirm: false });
    expect(await life.requestQuit()).toBe(true);
    expect(deps.confirmLeaveUpload).not.toHaveBeenCalled();
  });
});
