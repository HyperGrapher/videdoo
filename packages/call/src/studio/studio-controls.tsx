import { LAYOUT_PRESETS, type LayoutPreset } from '@videdoo/media';
import { Camera, Eraser, Monitor, PenLine } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { InkToolbar } from '../slides/ink-toolbar';
import { RecordingStatus } from './recording-status';
import type { Studio } from './use-studio';

/** Layout presets, sources, camera settings, the student pen switch and the teacher's ink. */
export function StudioControls({ studio }: { studio: Studio }) {
  const { t } = useTranslation('common');
  const {
    layout,
    setLayout,
    screenOn,
    shareScreen,
    stopShare,
    shareFailed,
    camera2On,
    toggleCamera2,
    settings,
    setCameraSettings,
    studentPen,
    setStudentPen,
    penAvailable,
    drawingSurface,
    inkChoice,
    setInkChoice,
    undo,
    clearPage,
    clearStudentInk,
    open,
  } = studio;

  return (
    <div className="flex flex-col gap-3" data-testid="studio-controls">
      <RecordingStatus />
      <div
        role="toolbar"
        aria-label={t('call.studio.layout.label')}
        className="flex flex-wrap items-center gap-2"
      >
        {LAYOUT_PRESETS.map((preset: LayoutPreset, index) => (
          <Button
            key={preset}
            type="button"
            size="sm"
            variant={layout === preset ? 'secondary' : 'outline'}
            aria-pressed={layout === preset}
            aria-keyshortcuts={String(index + 1)}
            data-testid={`layout-${preset}`}
            onClick={() => setLayout(preset)}
          >
            {t(`call.studio.layout.${preset}`)}
          </Button>
        ))}
      </div>

      <div
        role="toolbar"
        aria-label={t('call.studio.sources.label')}
        className="flex flex-wrap items-center gap-2"
      >
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={screenOn}
          data-testid="share-screen"
          onClick={() => (screenOn ? stopShare() : void shareScreen())}
        >
          <Monitor />
          {t(screenOn ? 'call.studio.sources.stopShare' : 'call.studio.sources.share')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant="outline"
          aria-pressed={camera2On}
          data-testid="toggle-camera2"
          onClick={() => void toggleCamera2()}
        >
          <Camera />
          {t(camera2On ? 'call.studio.sources.stopCamera2' : 'call.studio.sources.startCamera2')}
        </Button>
        <Button
          type="button"
          size="sm"
          variant={studentPen ? 'secondary' : 'outline'}
          aria-pressed={studentPen}
          aria-keyshortcuts="p"
          data-testid="student-pen-switch"
          onClick={() => setStudentPen(!studentPen)}
        >
          <PenLine />
          {t('call.studio.pen.switch')}
        </Button>
      </div>
      {shareFailed ? (
        <p role="alert" className="text-sm text-destructive">
          {t('call.studio.sources.shareFailed')}
        </p>
      ) : null}
      <p className="text-xs text-muted-foreground" data-testid="student-pen-state">
        {screenOn
          ? t('call.studio.pen.hidden')
          : studentPen && penAvailable
            ? t('call.studio.pen.on')
            : t('call.studio.pen.off')}
      </p>

      <details className="rounded-lg border p-2">
        <summary className="cursor-pointer text-sm font-medium">
          {t('call.studio.camera.label')}
        </summary>
        <div className="mt-2 flex flex-col gap-3">
          {(['camera', 'camera2'] as const)
            .filter((name) => name === 'camera' || camera2On)
            .map((name) => {
              const current = settings[name];
              const cropped = (current.crop?.w ?? 1) < 1;
              return (
                <fieldset key={name} className="flex flex-wrap items-center gap-2">
                  <legend className="mb-1 text-sm text-muted-foreground">
                    {t(name === 'camera' ? 'call.studio.camera.main' : 'call.studio.camera.second')}
                  </legend>
                  <Button
                    type="button"
                    size="sm"
                    variant={cropped ? 'secondary' : 'outline'}
                    aria-pressed={cropped}
                    data-testid={`${name}-crop`}
                    onClick={() =>
                      setCameraSettings(name, {
                        crop: cropped
                          ? { x: 0, y: 0, w: 1, h: 1 }
                          : { x: 0.1, y: 0.1, w: 0.8, h: 0.8 },
                      })
                    }
                  >
                    {t('call.studio.camera.crop')}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid={`${name}-rotate`}
                    onClick={() =>
                      setCameraSettings(name, {
                        rotate: (((current.rotate ?? 0) + 90) % 360) as 0 | 90 | 180 | 270,
                      })
                    }
                  >
                    {t('call.studio.camera.rotate')}
                  </Button>
                  <label className="flex items-center gap-2 text-sm">
                    {t('call.studio.camera.contrast')}
                    <input
                      type="range"
                      min={0.5}
                      max={2}
                      step={0.1}
                      value={current.contrast ?? 1}
                      data-testid={`${name}-contrast`}
                      onChange={(event) =>
                        setCameraSettings(name, { contrast: Number(event.target.value) })
                      }
                    />
                  </label>
                  <Button
                    type="button"
                    size="sm"
                    variant="ghost"
                    onClick={() =>
                      setCameraSettings(name, {
                        crop: { x: 0, y: 0, w: 1, h: 1 },
                        rotate: 0,
                        contrast: 1,
                      })
                    }
                  >
                    {t('call.studio.camera.reset')}
                  </Button>
                </fieldset>
              );
            })}
        </div>
      </details>

      {open && drawingSurface ? (
        <InkToolbar author="teacher" value={inkChoice} onChange={setInkChoice} onUndo={undo}>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="clear-page"
            onClick={clearPage}
          >
            <Eraser />
            {t('call.studio.clearPage')}
          </Button>
          <Button
            type="button"
            size="sm"
            variant="outline"
            data-testid="clear-student-ink"
            onClick={clearStudentInk}
          >
            {t('call.studio.clearStudentInk')}
          </Button>
        </InkToolbar>
      ) : null}
      <p className="text-xs text-muted-foreground">{t('call.studio.hotkeys')}</p>
    </div>
  );
}
