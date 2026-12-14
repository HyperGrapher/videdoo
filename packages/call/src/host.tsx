import { createContext, useContext, useMemo, type ReactNode } from 'react';
import { desktopRecordingBackend, type RecordingBackend } from './lib/recording-backend';

export interface BackLinkProps {
  /** Where a link goes when the host has pages: `/teach/lessons` or `/app/lessons`. */
  to: string;
  className?: string;
  children: ReactNode;
}

export type RenderBackLink = (props: BackLinkProps) => ReactNode;

const plainBackLink: RenderBackLink = ({ to, className, children }) => (
  <a href={to} className={className}>
    {children}
  </a>
);

/** Lets the host choose what to share before the browser's `getDisplayMedia` runs. */
export type PickScreen = () => Promise<boolean>;

interface Host {
  backLink: RenderBackLink;
  /** Absent on the web, where the browser shows its own picker. */
  pickScreen?: PickScreen;
  /**
   * Where the teacher's recording goes. Absent: the desktop app's bridge when there is one, and
   * otherwise nothing is recorded (the plain browser studio of the tests).
   */
  recording?: RecordingBackend;
  /** The teacher's browser cannot record, so a lesson cannot start here (decision 19). */
  recordingUnsupported?: boolean;
}

const HostContext = createContext<Host>({ backLink: plainBackLink });

/**
 * The room is shared by the web app (which has pages and a router) and the desktop app (which has
 * none). The host says how "Back to lessons" is shown: a router link on the web, a button in the
 * desktop app. The desktop app also opens its own screen and window picker before sharing
 * (`pickScreen`; false means the teacher cancelled). Without a provider the room uses a plain
 * link and the browser's picker.
 */
export function CallHostProvider({
  backLink,
  pickScreen,
  recording,
  recordingUnsupported,
  children,
}: {
  backLink: RenderBackLink;
  pickScreen?: PickScreen;
  recording?: RecordingBackend;
  recordingUnsupported?: boolean;
  children: ReactNode;
}) {
  const value = useMemo(
    () => ({ backLink, pickScreen, recording, recordingUnsupported }),
    [backLink, pickScreen, recording, recordingUnsupported],
  );
  return <HostContext.Provider value={value}>{children}</HostContext.Provider>;
}

export function useBackLink(): RenderBackLink {
  return useContext(HostContext).backLink;
}

export function usePickScreen(): PickScreen | undefined {
  return useContext(HostContext).pickScreen;
}

/**
 * Where the recording goes: the desktop app's bridge when the page runs inside it, else the host's
 * own backend (the browser studio); undefined where nothing can be recorded.
 */
export function useRecordingBackend(): RecordingBackend | undefined {
  const host = useContext(HostContext);
  return useMemo(() => desktopRecordingBackend() ?? host.recording, [host.recording]);
}

/** True when this host must record but cannot (a browser without the pieces it needs). */
export function useRecordingUnsupported(): boolean {
  return useContext(HostContext).recordingUnsupported === true;
}
