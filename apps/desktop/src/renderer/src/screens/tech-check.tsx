import { api } from '@videdoo/backend/api';
import { useAction, useConvex, useMutation, useQuery } from 'convex/react';
import { CheckCircle2, CircleAlert, CircleX, Loader2 } from 'lucide-react';
import { useState } from 'react';
import { useTranslation } from 'react-i18next';
import {
  evaluateTechCheck,
  megabitsPerSecond,
  type CheckStatus,
  type TechCheckResult,
} from '@videdoo/shared';
import { Logo } from '@videdoo/ui/app-shell';
import { Button } from '@videdoo/ui/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@videdoo/ui/components/ui/card';
import { bridge, WEB_ORIGIN } from '../lib/bridge';
import { checkDevices, measureRtt, relayAvailable, type RelayPeer } from '../lib/tech-check';

type Row = 'camera' | 'microphone' | 'network' | 'turn' | 'upload';
const ROWS: Row[] = ['camera', 'microphone', 'network', 'turn', 'upload'];

interface Outcome {
  result: TechCheckResult;
  rttMs: number | null;
  uploadMbps: number | null;
  turnOk: boolean;
  saved: boolean;
}

/** The icon of a row; the words next to it carry the meaning too (not color alone). */
function StatusIcon({ status, running }: { status: CheckStatus | null; running: boolean }) {
  const { t } = useTranslation('common');
  if (running) {
    return <Loader2 aria-label={t('desktop.techCheck.running')} className="size-5 animate-spin" />;
  }
  if (status === 'pass') return <CheckCircle2 aria-hidden="true" className="size-5 text-primary" />;
  if (status === 'warn')
    return <CircleAlert aria-hidden="true" className="size-5 text-muted-foreground" />;
  if (status === 'fail') return <CircleX aria-hidden="true" className="size-5 text-destructive" />;
  return <span aria-hidden="true" className="size-5" />;
}

/**
 * The tech check for teacher applications (plan/06): camera and microphone, the round trip to our
 * server, whether a relay (TURN) works, and the upload speed to our storage. A passing result is
 * saved on the application, where the website shows it.
 */
export function TechCheckScreen() {
  const { t } = useTranslation('common');
  const convex = useConvex();
  const begin = useAction(api.techCheck.begin);
  const save = useMutation(api.techCheck.save);
  const mine = useQuery(api.teacherApplications.mine);
  const [stage, setStage] = useState<Row | null>(null);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  const [error, setError] = useState<'limit' | 'failed' | null>(null);

  const run = async () => {
    setError(null);
    setOutcome(null);
    try {
      setStage('camera');
      const devices = await checkDevices(navigator.mediaDevices);
      setStage('network');
      const rttMs = await measureRtt(
        () => convex.query(api.health.ping, {}),
        () => performance.now(),
      );
      setStage('turn');
      const plan = await begin({});
      const turnOk = await relayAvailable(
        (config) => new RTCPeerConnection(config as RTCConfiguration) as unknown as RelayPeer,
        plan.iceServers,
      );
      setStage('upload');
      let uploadMbps: number | null = null;
      if (plan.upload) {
        const probe = await bridge.techCheck.uploadProbe(plan.upload);
        uploadMbps = probe.ok ? megabitsPerSecond(plan.upload.bytes, probe.seconds) : null;
      }
      const result = evaluateTechCheck({
        cameraOk: devices.cameraOk,
        microphoneOk: devices.microphoneOk,
        rttMs,
        turnOk,
        uploadMbps,
      });
      let saved = false;
      if (result.passed && uploadMbps !== null) {
        saved = (await save({ passed: true, uploadMbps, turnOk })).saved;
      }
      setOutcome({ result, rttMs, uploadMbps, turnOk, saved });
    } catch (cause) {
      const code = (cause as { data?: { code?: string } } | null)?.data?.code;
      setError(code === 'TOO_MANY_REQUESTS' ? 'limit' : 'failed');
    } finally {
      setStage(null);
    }
  };

  const saved = mine?.application?.techCheck;
  const detail = (row: Row): string => {
    if (!outcome) return '';
    const { result } = outcome;
    const status = result[row];
    const key = `desktop.techCheck.rows.${row}.${status}`;
    return t(key, {
      ms: Math.round(outcome.rttMs ?? 0),
      mbps: outcome.uploadMbps === null ? 0 : Math.round(outcome.uploadMbps * 10) / 10,
    });
  };

  return (
    <div className="min-h-dvh bg-background text-foreground">
      <header className="flex h-14 items-center justify-between border-b bg-card px-4">
        <Logo />
        <Button variant="outline" size="sm" onClick={() => void bridge.auth.signOut()}>
          {t('desktop.home.signOut')}
        </Button>
      </header>
      <main className="mx-auto flex max-w-[720px] flex-col gap-4 px-4 py-6">
        <h1 className="text-2xl font-semibold tracking-tight">{t('desktop.techCheck.title')}</h1>
        <p className="text-sm text-muted-foreground">{t('desktop.techCheck.intro')}</p>

        {saved ? (
          <p data-testid="tech-check-saved" className="text-sm">
            {t('desktop.techCheck.savedBefore', {
              date: new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(
                saved.passedAt,
              ),
              mbps: saved.uploadMbps,
            })}
          </p>
        ) : null}

        <Card>
          <CardHeader>
            <CardTitle>
              <h2 className="text-lg font-medium">{t('desktop.techCheck.results')}</h2>
            </CardTitle>
          </CardHeader>
          <CardContent className="flex flex-col gap-3">
            <ul className="flex flex-col gap-3">
              {ROWS.map((row) => (
                <li key={row} data-testid={`check-${row}`} className="flex items-start gap-3">
                  <StatusIcon
                    status={outcome?.result[row] ?? null}
                    running={stage === row || (stage === 'camera' && row === 'microphone')}
                  />
                  <div className="flex flex-col">
                    <span className="font-medium">{t(`desktop.techCheck.rows.${row}.name`)}</span>
                    <span className="text-sm text-muted-foreground">{detail(row)}</span>
                  </div>
                </li>
              ))}
            </ul>
            <div className="flex flex-wrap items-center gap-3">
              <Button disabled={stage !== null} onClick={() => void run()}>
                {outcome
                  ? t('desktop.techCheck.again')
                  : stage
                    ? t('desktop.techCheck.running')
                    : t('desktop.techCheck.run')}
              </Button>
              {stage ? (
                <output className="text-sm">{t(`desktop.techCheck.step.${stage}`)}</output>
              ) : null}
            </div>
            {outcome ? (
              <output
                data-testid="tech-check-verdict"
                className={
                  outcome.result.passed ? 'text-sm font-medium' : 'text-sm text-destructive'
                }
              >
                {outcome.result.passed
                  ? outcome.saved
                    ? t('desktop.techCheck.passedSaved')
                    : t('desktop.techCheck.passed')
                  : t('desktop.techCheck.failed')}
              </output>
            ) : null}
            {error ? (
              <p role="alert" className="text-sm text-destructive">
                {t(error === 'limit' ? 'desktop.techCheck.limit' : 'desktop.techCheck.error')}
              </p>
            ) : null}
          </CardContent>
        </Card>

        <Button
          variant="outline"
          className="self-start"
          onClick={() => void bridge.openExternal(`${WEB_ORIGIN}/teach/apply`)}
        >
          {t('desktop.techCheck.backToApplication')}
        </Button>
      </main>
    </div>
  );
}
