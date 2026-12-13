import type { ScreenChoice, ScreenSource } from '@videdoo/shared/desktop-bridge';

/** The few members of Electron's `desktopCapturer` source that the picker reads. */
export interface CapturerSource {
  id: string;
  name: string;
  thumbnail: { toDataURL(): string; isEmpty(): boolean };
  appIcon?: { toDataURL(): string; isEmpty(): boolean } | null;
}

export interface CapturerLike {
  getSources(options: {
    types: ('screen' | 'window')[];
    thumbnailSize: { width: number; height: number };
    fetchWindowIcons: boolean;
  }): Promise<CapturerSource[]>;
}

type DisplayMediaCallback<S> = (streams: { video?: S; audio?: 'loopback' }) => void;

/**
 * Our own screen and window picker (plan/06). The renderer lists the sources, shows its own
 * dialog, and calls `choose`; the next `getDisplayMedia` then gets exactly that source through
 * `setDisplayMediaRequestHandler`. A request without a choice is denied, so a page can never
 * capture the screen on its own. A choice works once.
 */
export class ScreenPicker {
  private choice: ScreenChoice | null = null;

  constructor(
    private readonly capturer: CapturerLike,
    private readonly thumbnailSize = { width: 320, height: 180 },
  ) {}

  async list(): Promise<ScreenSource[]> {
    const sources = await this.capturer.getSources({
      types: ['screen', 'window'],
      thumbnailSize: this.thumbnailSize,
      fetchWindowIcons: true,
    });
    return sources
      .filter((source) => !source.thumbnail.isEmpty())
      .map((source) => ({
        id: source.id,
        name: source.name,
        kind: source.id.startsWith('screen:') ? ('screen' as const) : ('window' as const),
        thumbnail: source.thumbnail.toDataURL(),
        ...(source.appIcon && !source.appIcon.isEmpty()
          ? { appIcon: source.appIcon.toDataURL() }
          : {}),
      }));
  }

  choose(choice: ScreenChoice | null): void {
    this.choice = choice;
  }

  /** For `session.setDisplayMediaRequestHandler`. */
  async handleRequest<S extends CapturerSource>(
    callback: DisplayMediaCallback<S>,
    getSource: (id: string) => Promise<S | undefined>,
  ): Promise<void> {
    const choice = this.choice;
    this.choice = null;
    if (!choice) return callback({});
    const source = await getSource(choice.id).catch(() => undefined);
    // The window may have closed since the teacher picked it.
    if (!source) return callback({});
    // Loopback is the computer's sound; Electron supports it on Windows only.
    callback({ video: source, ...(choice.systemAudio ? { audio: 'loopback' as const } : {}) });
  }
}
