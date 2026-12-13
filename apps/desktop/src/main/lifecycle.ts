/** What the controller needs from Electron, so it can be tested without it. */
export interface LifecycleDeps {
  /** Hides the main window (it keeps running in the tray). */
  hideWindow(): void;
  /** Shows a message once, the first time the window is hidden instead of closed. */
  notifyStillRunning(): void;
  /** Asks the teacher; true means "leave anyway". */
  confirmLeaveLesson(): Promise<boolean>;
  /** True while a recording is still being uploaded. */
  hasPendingUpload(): boolean;
  /** Asks the teacher, with the upload's progress and deadline; true means "quit anyway". */
  confirmLeaveUpload(): Promise<boolean>;
  quit(): void;
}

interface CloseEvent {
  preventDefault(): void;
}

/**
 * Window and quit behaviour (plan/06 "Window and quit behaviour"):
 * - closing the window hides it; the app keeps running in the tray,
 * - Quit during a live lesson asks first,
 * - once a quit is agreed, closing the window really closes it.
 * - Quit with a recording still uploading asks too (M11): the upload stops and continues the next
 *   time the app starts.
 */
export class Lifecycle {
  private lessonActive = false;
  private quitting = false;
  private toldAboutTray = false;

  constructor(private readonly deps: LifecycleDeps) {}

  /** A quit has been agreed: the windows really close and the app really ends. */
  get isQuitting(): boolean {
    return this.quitting;
  }

  get inLesson(): boolean {
    return this.lessonActive;
  }

  setLessonActive(active: boolean): void {
    this.lessonActive = active;
  }

  /** Handler for the window's `close` event. */
  onWindowClose(event: CloseEvent): void {
    if (this.quitting) return;
    event.preventDefault();
    this.deps.hideWindow();
    if (!this.toldAboutTray) {
      this.toldAboutTray = true;
      this.deps.notifyStillRunning();
    }
  }

  /**
   * The quit is already agreed (installing an update, which the updater only starts outside a
   * lesson): let the next quit and window close through.
   */
  allowQuit(): void {
    this.quitting = true;
  }

  /** Tray "Quit", the menu, or `app.quit()` from anywhere. Resolves true when the app is quitting. */
  async requestQuit(): Promise<boolean> {
    if (this.quitting) return true;
    if (this.lessonActive && !(await this.deps.confirmLeaveLesson())) return false;
    if (this.deps.hasPendingUpload() && !(await this.deps.confirmLeaveUpload())) return false;
    this.quitting = true;
    this.deps.quit();
    return true;
  }

  /** Handler for `before-quit`: a quit that did not come through `requestQuit` is checked here. */
  onBeforeQuit(event: CloseEvent): void {
    if (this.quitting) return;
    event.preventDefault();
    void this.requestQuit();
  }
}
