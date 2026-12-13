import type { Id } from '@videdoo/backend/dataModel';
import { CallHostProvider, CallRoom, type BackLinkProps } from '@videdoo/call';
import { useCallStore } from '@videdoo/media';
import { ArrowLeft } from 'lucide-react';
import { useEffect } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { bridge } from '../lib/bridge';
import { pickScreen } from '../lib/picker-store';
import { useShell } from '../lib/shell-store';

// A button instead of a link: the app has no pages (stable function, so the host value is stable).
function backLink({ className, children }: BackLinkProps) {
  return (
    <button type="button" className={className} onClick={() => useShell.getState().closeStudio()}>
      {children}
    </button>
  );
}

/** The teacher studio of one lesson: the same room as the web's /studio page, plus our picker. */
export function StudioScreen({ lessonId }: { lessonId: string }) {
  const { t } = useTranslation('common');
  const joined = useCallStore((state) => state.joined);
  const saving = useCallStore((state) => state.recordingStatus === 'finalizing');
  // Quitting asks first from the moment the teacher is in the call until they leave, and while the
  // recording is being joined into its file.
  const active = joined || saving;
  useEffect(() => {
    bridge.lessons.setActive(active);
    return () => bridge.lessons.setActive(false);
  }, [active]);

  return (
    <CallHostProvider backLink={backLink} pickScreen={pickScreen}>
      {/* Before joining there is no other way back; once in the call, End lesson leads out. */}
      {joined ? null : (
        <div className="border-b bg-card px-4 py-2">
          <Button variant="ghost" size="sm" onClick={() => useShell.getState().closeStudio()}>
            <ArrowLeft aria-hidden="true" />
            {t('desktop.studio.back')}
          </Button>
        </div>
      )}
      <CallRoom lessonId={lessonId as Id<'lessons'>} side="teacher" />
    </CallHostProvider>
  );
}
