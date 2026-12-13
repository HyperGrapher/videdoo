import {
  listDevices,
  openDevice,
  stopStream,
  type DeviceFailure,
  type DeviceList,
} from '@videdoo/media';
import { useCallback, useEffect, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { Field, FieldLabel } from '@videdoo/ui/components/ui/field';
import { LevelMeter } from './level-meter';
import type { LocalDevices } from './use-lesson-call';
import { VideoTile } from './video-tile';

/** The streams the check has open, so leaving the page releases the devices unless they were handed to the call. */
class HeldStreams {
  private streams: Record<'camera' | 'mic', MediaStream | null> = { camera: null, mic: null };
  private handedOff = false;
  set(kind: 'camera' | 'mic', stream: MediaStream | null) {
    this.streams[kind] = stream;
  }
  close(kind: 'camera' | 'mic') {
    stopStream(this.streams[kind]);
    this.streams[kind] = null;
  }
  handOff() {
    this.handedOff = true;
  }
  releaseUnlessHandedOff() {
    if (this.handedOff) return;
    this.close('camera');
    this.close('mic');
  }
}

const selectClass =
  'h-9 w-full rounded-md border border-input bg-background px-2 text-sm outline-none focus-visible:ring-2 focus-visible:ring-ring';

/**
 * The device check (plan/05): camera preview, microphone level, device pickers. It never blocks:
 * a missing or blocked device only turns that device off, and "Continue without" says so. The
 * streams are handed to the call when the person joins.
 */
export function DeviceCheck({
  canJoin,
  joining,
  joinNote,
  onJoin,
}: {
  canJoin: boolean;
  joining: boolean;
  joinNote?: string;
  onJoin: (devices: LocalDevices) => void;
}) {
  const { t } = useTranslation('common');
  const [camera, setCamera] = useState<MediaStream | null>(null);
  const [mic, setMic] = useState<MediaStream | null>(null);
  const [cameraFailure, setCameraFailure] = useState<DeviceFailure | null>(null);
  const [micFailure, setMicFailure] = useState<DeviceFailure | null>(null);
  // True while a device is being opened (the browser may be asking permission). Joining then would
  // send the call without that device and never pick it up later, so Join waits for the answer.
  const [cameraOpening, setCameraOpening] = useState(true);
  const [micOpening, setMicOpening] = useState(true);
  const [skipCamera, setSkipCamera] = useState(false);
  const [skipMic, setSkipMic] = useState(false);
  const [devices, setDevices] = useState<DeviceList>({ microphones: [], cameras: [] });
  const [held] = useState(() => new HeldStreams());

  const startCamera = useCallback(
    async (deviceId?: string) => {
      held.close('camera');
      setCameraOpening(true);
      const result = await openDevice('video', deviceId);
      held.set('camera', result.stream);
      setCamera(result.stream);
      setCameraFailure(result.failure);
      setCameraOpening(false);
      setDevices(await listDevices());
    },
    [held],
  );
  const startMic = useCallback(
    async (deviceId?: string) => {
      held.close('mic');
      setMicOpening(true);
      const result = await openDevice('audio', deviceId);
      held.set('mic', result.stream);
      setMic(result.stream);
      setMicFailure(result.failure);
      setMicOpening(false);
      setDevices(await listDevices());
    },
    [held],
  );

  // The devices are an external system: open them when the check appears, release them when it goes.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    void startCamera();
    void startMic();
    return () => held.releaseUnlessHandedOff();
  }, [held, startCamera, startMic]);

  const join = () => {
    held.handOff();
    if (skipCamera) stopStream(camera);
    if (skipMic) stopStream(mic);
    onJoin({ camera: skipCamera ? null : camera, mic: skipMic ? null : mic });
  };

  // A device that failed or is skipped counts as answered: the check never blocks on a missing device.
  const checking = (cameraOpening && !skipCamera) || (micOpening && !skipMic);

  const cameraTrackId = camera?.getVideoTracks()[0]?.getSettings().deviceId;
  const micTrackId = mic?.getAudioTracks()[0]?.getSettings().deviceId;

  return (
    <section aria-labelledby="device-check-title" className="flex flex-col gap-4">
      <div>
        <h2 id="device-check-title" className="text-lg font-semibold">
          {t('call.deviceCheck.title')}
        </h2>
        <p className="text-sm text-muted-foreground">{t('call.deviceCheck.body')}</p>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-3">
          <VideoTile
            stream={skipCamera ? null : camera}
            label={t('call.deviceCheck.camera')}
            muted
            mirrored
            testId="device-preview"
            className="aspect-video"
          />
          {cameraFailure ? (
            <output className="block text-sm text-muted-foreground" data-testid="camera-failure">
              {t(`call.deviceCheck.failures.${cameraFailure}`)}
            </output>
          ) : null}
          {skipCamera ? (
            <p className="text-sm text-muted-foreground">{t('call.deviceCheck.cameraOff')}</p>
          ) : null}
        </div>
        <div className="flex flex-col gap-3">
          <Field>
            <FieldLabel htmlFor="camera-select">{t('call.deviceCheck.camera')}</FieldLabel>
            <select
              id="camera-select"
              className={selectClass}
              value={cameraTrackId ?? ''}
              disabled={devices.cameras.length === 0 || skipCamera}
              onChange={(event) => void startCamera(event.target.value || undefined)}
            >
              {devices.cameras.length === 0 ? (
                <option value="">{t('call.deviceCheck.defaultDevice')}</option>
              ) : null}
              {devices.cameras.map((device, index) => (
                <option key={device.deviceId || index} value={device.deviceId}>
                  {device.label || `${t('call.deviceCheck.camera')} ${index + 1}`}
                </option>
              ))}
            </select>
          </Field>
          <Field>
            <FieldLabel htmlFor="mic-select">{t('call.deviceCheck.microphone')}</FieldLabel>
            <select
              id="mic-select"
              className={selectClass}
              value={micTrackId ?? ''}
              disabled={devices.microphones.length === 0 || skipMic}
              onChange={(event) => void startMic(event.target.value || undefined)}
            >
              {devices.microphones.length === 0 ? (
                <option value="">{t('call.deviceCheck.defaultDevice')}</option>
              ) : null}
              {devices.microphones.map((device, index) => (
                <option key={device.deviceId || index} value={device.deviceId}>
                  {device.label || `${t('call.deviceCheck.microphone')} ${index + 1}`}
                </option>
              ))}
            </select>
          </Field>
          <div className="flex flex-col gap-1">
            <span className="text-sm font-medium">{t('call.deviceCheck.level')}</span>
            <LevelMeter stream={skipMic ? null : mic} label={t('call.deviceCheck.level')} />
          </div>
          {micFailure ? (
            <output className="block text-sm text-muted-foreground" data-testid="mic-failure">
              {t(`call.deviceCheck.failures.${micFailure}`)}
            </output>
          ) : null}
          {skipMic ? (
            <p className="text-sm text-muted-foreground">{t('call.deviceCheck.micOff')}</p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={skipCamera}
              onClick={() => setSkipCamera((value) => !value)}
            >
              {t('call.deviceCheck.noCamera')}
            </Button>
            <Button
              type="button"
              variant="outline"
              size="sm"
              aria-pressed={skipMic}
              onClick={() => setSkipMic((value) => !value)}
            >
              {t('call.deviceCheck.noMicrophone')}
            </Button>
            {cameraFailure || micFailure ? (
              <Button
                type="button"
                variant="ghost"
                size="sm"
                onClick={() => {
                  void startCamera();
                  void startMic();
                }}
              >
                {t('call.deviceCheck.retry')}
              </Button>
            ) : null}
          </div>
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <Button
          type="button"
          size="lg"
          disabled={!canJoin || joining || checking}
          onClick={join}
          data-testid="join-lesson"
        >
          {joining ? t('call.joining') : t('call.join')}
        </Button>
        {joinNote ? <p className="text-sm text-muted-foreground">{joinNote}</p> : null}
        {checking && canJoin ? (
          <output className="text-sm text-muted-foreground" data-testid="devices-checking">
            {t('call.deviceCheck.checking')}
          </output>
        ) : null}
      </div>
    </section>
  );
}
