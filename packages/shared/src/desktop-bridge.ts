import { z } from 'zod';

/** Result of `desktopBridge.version()`. Validated on both sides of the IPC boundary. */
export const appVersionSchema = z.object({
  version: z.string().min(1),
  platform: z.string().min(1),
});
export type AppVersion = z.infer<typeof appVersionSchema>;

/** IPC channel names, shared by main and preload so they cannot drift apart. */
export const IPC = {
  version: 'desktop:version',
} as const;

/**
 * API that the preload script exposes as `window.desktopBridge`.
 * The renderer never imports Node or Electron; it uses only this (see plan/06).
 * More members (recording, uploads, ...) come in later milestones.
 */
export interface DesktopBridge {
  version(): Promise<AppVersion>;
}
