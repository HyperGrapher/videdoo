import { Link } from '@tanstack/react-router';
import { CallHostProvider, type BackLinkProps } from '@videdoo/call';
import { createBrowserRecordingBackend } from '~/lib/browser-recording/backend';
import { browserRecordingSupported, browserStores } from '~/lib/browser-recording/browser-stores';
import { notifyRecordingsChanged } from '~/lib/browser-recording/upload-store';
import { BrowserUploads } from '~/components/browser-uploads';

const renderBackLink = ({ to, className, children }: BackLinkProps) => (
  <Link to={to} className={className}>
    {children}
  </Link>
);

const supported = browserRecordingSupported();
const browserBackend = supported
  ? (() => {
      const backend = createBrowserRecordingBackend(browserStores);
      return {
        ...backend,
        // The upload starts as soon as the recording is joined.
        finalize: async (handle: Parameters<typeof backend.finalize>[0]) => {
          try {
            return await backend.finalize(handle);
          } finally {
            notifyRecordingsChanged();
          }
        },
      };
    })()
  : undefined;

/**
 * Tells the shared lesson room how this host works: "Back to lessons" is a router link, and a
 * teacher's studio records in the browser (plan/07) when the browser can, and otherwise refuses
 * to start (decision 19: every lesson is recorded).
 */
export function WebCallHost({
  children,
  teacher = false,
}: {
  children: React.ReactNode;
  /** The teacher's studio: records in this browser and uploads afterwards. */
  teacher?: boolean;
}) {
  return (
    <CallHostProvider
      backLink={renderBackLink}
      {...(teacher ? { recording: browserBackend, recordingUnsupported: !supported } : {})}
    >
      {children}
      {teacher ? <BrowserUploads /> : null}
    </CallHostProvider>
  );
}
