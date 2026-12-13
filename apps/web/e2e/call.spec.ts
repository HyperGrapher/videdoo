import type { Browser, BrowserContext, Page } from '@playwright/test';
import { joinToFastStart, summarizeRecording } from '@videdoo/media/remux';
import { BufferSource, BufferTarget } from 'mediabunny';
import { convexRun } from './support/clerk-users';
import { authTest as test, expect, signInAs } from './support/fixtures';
import { noAxeViolations } from './support/axe';

type Window = typeof window & {
  __pcs: (RTCPeerConnection & { iceConnectionState: string })[];
  __restarts: number;
};

/** Lets a test reach the page's peer connections and count ICE restarts (only in these tests). */
function capturePeerConnections() {
  const w = window as unknown as Window;
  const Native = window.RTCPeerConnection;
  w.__pcs = [];
  w.__restarts = 0;
  const restart = Native.prototype.restartIce;
  Native.prototype.restartIce = function (this: RTCPeerConnection) {
    w.__restarts++;
    return restart.call(this);
  };
  window.RTCPeerConnection = class extends Native {
    constructor(...args: ConstructorParameters<typeof RTCPeerConnection>) {
      super(...args);
      w.__pcs.push(this as never);
    }
  };
}

/** Makes the page's newest connection report an ICE state, like a dropped network would. */
async function forceIceState(page: Page, state: 'disconnected' | null) {
  await page.evaluate((forced) => {
    const pc = (window as unknown as Window).__pcs.at(-1);
    if (!pc) throw new Error('no peer connection');
    if (forced) {
      Object.defineProperty(pc, 'iceConnectionState', { configurable: true, get: () => forced });
    } else {
      Reflect.deleteProperty(pc, 'iceConnectionState');
    }
    pc.dispatchEvent(new Event('iceconnectionstatechange'));
  }, state);
}

type RecordingWindow = typeof window & {
  __rec: {
    lessonId: string;
    chunks: { position: number; bytes: Uint8Array }[];
    finalized: boolean;
    opened: number;
  };
};

/**
 * Stands in for the desktop app's bridge (plan/06): the studio records through
 * `window.desktopBridge.recording`, and this keeps the pieces in memory, in order, where the real
 * bridge writes them to `recordings/<lessonId>/` on disk. Only the recording calls are needed.
 */
function installRecordingBridge() {
  const w = window as unknown as RecordingWindow & { desktopBridge: unknown };
  w.__rec = { lessonId: '', chunks: [], finalized: false, opened: 0 };
  w.desktopBridge = {
    recording: {
      open: async (lessonId: string) => {
        w.__rec.lessonId = lessonId;
        w.__rec.opened += 1;
        return { id: 'test-handle', lessonId };
      },
      writeChunk: async (_handle: unknown, bytes: Uint8Array, position: number) => {
        const size = w.__rec.chunks.reduce((sum, chunk) => sum + chunk.bytes.byteLength, 0);
        if (position !== size) throw new Error(`write at ${position}, expected ${size}`);
        w.__rec.chunks.push({ position, bytes: bytes.slice() });
      },
      finalize: async () => {
        w.__rec.finalized = true;
        const bytes = w.__rec.chunks.reduce((sum, chunk) => sum + chunk.bytes.byteLength, 0);
        return { path: 'memory://lesson.mp4', bytes, durationSec: 0 };
      },
      diskSpace: async () => ({ freeBytes: 50_000_000_000 }),
    },
  };
}

/** Everything the page has "written", as one file (moved out of the page in slices). */
async function recordedFile(page: Page): Promise<Uint8Array> {
  const total = await page.evaluate(() =>
    (window as unknown as RecordingWindow).__rec.chunks.reduce(
      (sum, chunk) => sum + chunk.bytes.byteLength,
      0,
    ),
  );
  const out = new Uint8Array(total);
  const slice = 4 * 1024 * 1024;
  for (let at = 0; at < total; at += slice) {
    const base64 = await page.evaluate(
      async ([from, length]) => {
        const all = (window as unknown as RecordingWindow).__rec.chunks;
        const bytes = new Uint8Array(all.reduce((sum, chunk) => sum + chunk.bytes.byteLength, 0));
        for (const chunk of all) bytes.set(chunk.bytes, chunk.position);
        const part = bytes.subarray(from, from + length);
        let binary = '';
        for (let i = 0; i < part.length; i += 0x8000) {
          binary += String.fromCharCode(...part.subarray(i, i + 0x8000));
        }
        return btoa(binary);
      },
      [at, slice] as const,
    );
    out.set(Buffer.from(base64, 'base64'), at);
  }
  return out;
}

interface Rig {
  teacher: Page;
  student: Page;
  teacherContext: BrowserContext;
  studentContext: BrowserContext;
  lessonId: string;
}

async function openRig(
  browser: Browser,
  baseURL: string,
  options: { startsInMin?: number; durationMin?: 25 | 50 } = {},
): Promise<Rig> {
  await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_STUDENT_ID'] });
  await convexRun('devTools:deleteUser', { clerkId: process.env['E2E_ADMIN_ID'] });
  const make = async (key: 'admin' | 'student') => {
    const context = await browser.newContext({
      baseURL,
      colorScheme: 'light',
      permissions: ['camera', 'microphone'],
    });
    await context.addInitScript(capturePeerConnections);
    const page = await context.newPage();
    await signInAs(page, key, '/app');
    await expect(page.locator('main h1')).toBeVisible();
    return { context, page };
  };
  const teacher = await make('admin');
  const student = await make('student');
  await convexRun('devTools:makeTeacher', {
    clerkId: process.env['E2E_ADMIN_ID'],
    headline: 'Friendly Turkish for travellers',
    lesson25Cents: 1000,
    lesson50Cents: 2000,
    alwaysAvailable: true,
  });
  const lessonId = (await convexRun('devTools:createTestLesson', {
    teacherClerkId: process.env['E2E_ADMIN_ID'],
    studentClerkId: process.env['E2E_STUDENT_ID'],
    startsInMin: options.startsInMin ?? -1,
    durationMin: options.durationMin ?? 25,
  })) as string;
  return {
    teacher: teacher.page,
    student: student.page,
    teacherContext: teacher.context,
    studentContext: student.context,
    lessonId,
  };
}

async function closeRig(rig: Rig) {
  await rig.teacherContext.close();
  await rig.studentContext.close();
}

async function join(page: Page, path: string) {
  await page.goto(path);
  const button = page.getByTestId('join-lesson');
  await expect(button).toBeEnabled({ timeout: 20_000 });
  await button.click();
}

const joinStudent = (rig: Rig) => join(rig.student, `/lesson/${rig.lessonId}`);
const joinTeacher = (rig: Rig) => join(rig.teacher, `/studio/${rig.lessonId}`);

async function joinBoth(rig: Rig) {
  await joinTeacher(rig);
  await joinStudent(rig);
}

const detail = (page: Page, name: string) => page.getByTestId(`detail-${name}`);

async function number(page: Page, name: string): Promise<number> {
  const text = (await detail(page, name).textContent()) ?? '0';
  return Number.parseInt(text, 10) || 0;
}

async function expectConnected(page: Page) {
  await expect(detail(page, 'Link')).toHaveText('connected', { timeout: 30_000 });
}

async function expectFramesFlowing(page: Page) {
  await expect
    .poll(() => page.getByTestId('remote-video').evaluate((v: HTMLVideoElement) => v.videoWidth), {
      timeout: 30_000,
    })
    .toBeGreaterThan(0);
  const before = await number(page, 'Video frames received');
  await expect
    .poll(() => number(page, 'Video frames received'), { timeout: 15_000 })
    .toBeGreaterThan(before);
}

const lessonInfo = async (lessonId: string) =>
  (await convexRun('devTools:lessonInfo', { lessonId })) as {
    status: string;
    endedAt: number | null;
    verified: boolean | null;
    attendance: {
      teacher: { connectedMs: number };
      student: { connectedMs: number };
      bothConnectedMs: number;
    } | null;
    events: { type: string }[];
  };

const countEvents = (info: Awaited<ReturnType<typeof lessonInfo>>, type: string) =>
  info.events.filter((event) => event.type === type).length;

test.describe('call', () => {
  test.setTimeout(150_000);

  test('connects the studio and the room, exchanges data channel messages and counts attendance', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      for (const page of [rig.teacher, rig.student]) {
        await expectConnected(page);
        await expectFramesFlowing(page);
        await expect(page.getByTestId('lesson-timer')).toContainText('Time left');
      }
      // Data channel: the studio's state and the pings in both directions.
      for (const page of [rig.teacher, rig.student]) {
        await expect.poll(() => number(page, 'Data channel messages received')).toBeGreaterThan(0);
        await expect(detail(page, 'Data channel round trip')).toHaveText(/\d+ ms/);
      }
      // Attendance: both sides pinged, and the time both were connected is counted.
      await expect
        .poll(async () => (await lessonInfo(rig.lessonId)).attendance?.bothConnectedMs ?? 0, {
          timeout: 20_000,
        })
        .toBeGreaterThan(0);
      const info = await lessonInfo(rig.lessonId);
      expect(info.status).toBe('live');
      expect(info.attendance?.teacher.connectedMs).toBeGreaterThan(0);
      expect(info.attendance?.student.connectedMs).toBeGreaterThan(0);
      expect(countEvents(info, 'join')).toBe(2);
      expect(countEvents(info, 'ice_connected')).toBe(2);
    } finally {
      await closeRig(rig);
    }
  });

  test('restarts ICE from the teacher side after a dropped connection and recovers', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      await expectConnected(rig.teacher);
      await expectConnected(rig.student);
      await expectFramesFlowing(rig.student);

      await forceIceState(rig.teacher, 'disconnected');
      await forceIceState(rig.student, 'disconnected');
      await expect(rig.teacher.getByTestId('reconnecting')).toBeVisible();
      await expect(rig.student.getByTestId('reconnecting')).toBeVisible();
      // After 5 s only the impolite side (the teacher) restarts ICE.
      await expect
        .poll(() => rig.teacher.evaluate(() => (window as unknown as Window).__restarts), {
          timeout: 10_000,
        })
        .toBe(1);
      expect(await rig.student.evaluate(() => (window as unknown as Window).__restarts)).toBe(0);

      // The network comes back.
      await forceIceState(rig.teacher, null);
      await forceIceState(rig.student, null);
      await expectConnected(rig.teacher);
      await expectConnected(rig.student);
      await expect(rig.teacher.getByTestId('reconnecting')).toHaveCount(0);
      await expectFramesFlowing(rig.student);
      const before = await number(rig.student, 'Data channel messages received');
      await expect
        .poll(() => number(rig.student, 'Data channel messages received'))
        .toBeGreaterThan(before);

      const info = await lessonInfo(rig.lessonId);
      expect(countEvents(info, 'ice_disconnected')).toBe(2);
      expect(countEvents(info, 'ice_connected')).toBe(4);
    } finally {
      await closeRig(rig);
    }
  });

  test('audio only stops incoming video while audio and data channel messages continue', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      await expectFramesFlowing(rig.student);
      await rig.student.getByTestId('audio-only').click();
      await expect(rig.student.getByTestId('audio-only-note')).toBeVisible();
      await expect(rig.teacher.getByTestId('audio-only-note')).toBeVisible();

      // The last frames still in flight arrive; after that the count stands still.
      await rig.student.waitForTimeout(3_000);
      const frames = await number(rig.student, 'Video frames received');
      const audio = await number(rig.student, 'Audio packets received');
      const messages = await number(rig.student, 'Data channel messages received');
      await rig.student.waitForTimeout(5_000);
      expect(await number(rig.student, 'Video frames received')).toBe(frames);
      expect(await number(rig.student, 'Audio packets received')).toBeGreaterThan(audio);
      expect(await number(rig.student, 'Data channel messages received')).toBeGreaterThan(messages);
      // The student's own video stops too.
      const teacherFrames = await number(rig.teacher, 'Video frames received');
      await rig.teacher.waitForTimeout(5_000);
      expect(await number(rig.teacher, 'Video frames received')).toBe(teacherFrames);

      await rig.student.getByTestId('audio-only').click();
      await expect(rig.student.getByTestId('audio-only-note')).toHaveCount(0);
      await expect
        .poll(() => number(rig.student, 'Video frames received'), { timeout: 20_000 })
        .toBeGreaterThan(frames);

      const info = await lessonInfo(rig.lessonId);
      expect(countEvents(info, 'audio_only_on')).toBe(1);
      expect(countEvents(info, 'audio_only_off')).toBe(1);
    } finally {
      await closeRig(rig);
    }
  });

  test('lowers the video on a bad connection, suggests audio only and recovers', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      await expectConnected(rig.teacher);
      await expectConnected(rig.student);
      await expectFramesFlowing(rig.student);

      const maxBitrate = () =>
        rig.teacher.evaluate(() => {
          const pc = (window as unknown as Window).__pcs.at(-1)!;
          const sender = pc.getSenders().find((item) => item.track?.kind === 'video');
          return sender?.getParameters().encodings?.[0]?.maxBitrate ?? null;
        });
      // The teacher's connection reports a round trip of 0.9 s from now on.
      await rig.teacher.evaluate((rtt) => {
        const w = window as unknown as { __fakeRtt: number };
        w.__fakeRtt = rtt;
        const original = RTCPeerConnection.prototype.getStats;
        RTCPeerConnection.prototype.getStats = async function (this: RTCPeerConnection) {
          const report = await original.call(this);
          if (!w.__fakeRtt) return report;
          const map = new Map(report as unknown as Map<string, unknown>);
          map.set('fake-pair', {
            type: 'candidate-pair',
            nominated: true,
            state: 'succeeded',
            currentRoundTripTime: w.__fakeRtt,
            availableOutgoingBitrate: 3_000_000,
          });
          return map as unknown as RTCStatsReport;
        };
      }, 0.9);

      await expect(rig.teacher.getByTestId('quality-badge')).toHaveAttribute('data-level', 'bad', {
        timeout: 15_000,
      });
      // Sustained trouble lowers the outgoing video, one step at a time.
      await expect.poll(maxBitrate, { timeout: 20_000 }).toBeLessThanOrEqual(1_200_000);
      await expect.poll(() => number(rig.teacher, 'Video quality step')).toBeGreaterThanOrEqual(1);
      // Twenty seconds of bad suggests audio only.
      await expect(rig.teacher.getByText('Your connection is poor. Try Audio only.')).toBeVisible({
        timeout: 30_000,
      });
      // The line recovers, and the video climbs back to the top step.
      await rig.teacher.evaluate(() => {
        (window as unknown as { __fakeRtt: number }).__fakeRtt = 0;
      });
      await expect(rig.teacher.getByTestId('quality-badge')).toHaveAttribute('data-level', 'good', {
        timeout: 15_000,
      });
      await expect.poll(maxBitrate, { timeout: 60_000 }).toBe(2_500_000);
      await expect.poll(() => number(rig.teacher, 'Video quality step')).toBe(0);
    } finally {
      await closeRig(rig);
    }
  });

  test('rejoin builds a new connection, and a reload on either side recovers', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      await expectConnected(rig.student);
      await expectFramesFlowing(rig.student);

      await rig.student.getByTestId('rejoin').click();
      await expect
        .poll(() => rig.student.evaluate(() => (window as unknown as Window).__pcs.length))
        .toBe(2);
      await expectConnected(rig.student);
      await expectConnected(rig.teacher);
      await expectFramesFlowing(rig.student);
      await expectFramesFlowing(rig.teacher);
      expect(countEvents(await lessonInfo(rig.lessonId), 'rejoin')).toBe(1);

      // The student's tab is closed and opened again.
      await rig.student.reload();
      const button = rig.student.getByTestId('join-lesson');
      await expect(button).toBeEnabled({ timeout: 20_000 });
      await button.click();
      await expectConnected(rig.student);
      await expectConnected(rig.teacher);
      await expectFramesFlowing(rig.student);
      await expectFramesFlowing(rig.teacher);

      // The teacher's tab too.
      await rig.teacher.reload();
      const studio = rig.teacher.getByTestId('join-lesson');
      await expect(studio).toBeEnabled({ timeout: 20_000 });
      await studio.click();
      await expectConnected(rig.teacher);
      await expectConnected(rig.student);
      await expectFramesFlowing(rig.student);
    } finally {
      await closeRig(rig);
    }
  });

  test('shows the lesson timer notices and closes the room at the end plus the grace', async ({
    browser,
    baseURL,
  }) => {
    // Started 20.5 minutes ago: 4.5 minutes left.
    const rig = await openRig(browser, baseURL!, { startsInMin: -20.5 });
    try {
      await joinBoth(rig);
      await expectConnected(rig.student);
      await expect(rig.student.getByTestId('timer-notice')).toHaveText('5 minutes left');
      await expect(rig.teacher.getByTestId('timer-notice')).toHaveText('5 minutes left');
      await expect(rig.student.getByTestId('lesson-timer')).toContainText(/Time left 4:\d\d/);

      await convexRun('devTools:shiftTestLesson', { lessonId: rig.lessonId, startsInMin: -24.5 });
      await expect(rig.student.getByTestId('timer-notice')).toHaveText('1 minute left');

      // Past the end: over-time, the call carries on.
      await convexRun('devTools:shiftTestLesson', { lessonId: rig.lessonId, startsInMin: -26 });
      await expect(rig.student.getByTestId('lesson-timer')).toContainText(/Over time \+1:\d\d/);
      await expectConnected(rig.student);

      // Past the grace the room closes on both sides.
      await convexRun('devTools:shiftTestLesson', { lessonId: rig.lessonId, startsInMin: -32 });
      await expect(rig.student.getByTestId('room-closed')).toBeVisible();
      await expect(rig.teacher.getByTestId('room-closed')).toBeVisible();
      expect(await convexRun('lessons:closeDueRooms', {})).toBe(1);
      await expect(rig.student.getByTestId('call-ended')).toBeVisible();
      await expect(rig.teacher.getByTestId('call-ended')).toBeVisible();

      const info = await lessonInfo(rig.lessonId);
      expect(info.status).toBe('awaiting_confirmation');
      expect(info.endedAt).not.toBeNull();
      // Only a few seconds of the 25-minute slot were attended: not verified, over-time excluded.
      expect(info.verified).toBe(false);
      expect(info.attendance?.bothConnectedMs ?? 0).toBeLessThan(60_000);
    } finally {
      await closeRig(rig);
    }
  });

  test('the teacher can end the lesson, with a question while there is time left', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await joinBoth(rig);
      await expectConnected(rig.student);
      await rig.teacher.getByTestId('end-lesson').click();
      const dialog = rig.teacher.getByRole('alertdialog');
      await expect(dialog).toContainText('The lesson is not over yet');
      await rig.teacher.getByRole('button', { name: 'Keep going' }).click();
      await expect(dialog).toHaveCount(0);
      expect((await lessonInfo(rig.lessonId)).status).toBe('live');

      await rig.teacher.getByTestId('end-lesson').click();
      await rig.teacher.getByTestId('confirm-end').click();
      await expect(rig.teacher.getByTestId('call-ended')).toBeVisible();
      await expect(rig.student.getByTestId('call-ended')).toBeVisible();
      const info = await lessonInfo(rig.lessonId);
      expect(info.status).toBe('awaiting_confirmation');
      expect(info.endedAt).not.toBeNull();
    } finally {
      await closeRig(rig);
    }
  });

  test('waits for a slow camera before joining, so the call never starts without it', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      // The browser is slow to answer (for example, the camera permission prompt is still open).
      await rig.teacherContext.addInitScript(() => {
        const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices);
        navigator.mediaDevices.getUserMedia = async (constraints) => {
          await new Promise((resolve) => setTimeout(resolve, 4000));
          return original(constraints);
        };
      });
      await rig.teacher.goto(`/studio/${rig.lessonId}`);
      await expect(rig.teacher.getByTestId('devices-checking')).toBeVisible();
      await expect(rig.teacher.getByTestId('join-lesson')).toBeDisabled();
      await expect(rig.teacher.getByTestId('join-lesson')).toBeEnabled({ timeout: 20_000 });
      await expect(rig.teacher.getByTestId('devices-checking')).toHaveCount(0);
      await rig.teacher.getByTestId('join-lesson').click();
      await joinStudent(rig);
      await expectConnected(rig.student);
      // The student sees the teacher's camera: it was attached before the call began.
      await expectFramesFlowing(rig.student);
    } finally {
      await closeRig(rig);
    }
  });

  test('never blocks on devices: a student with no camera or microphone joins and receives', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      await rig.studentContext.addInitScript(() => {
        navigator.mediaDevices.getUserMedia = () =>
          Promise.reject(new DOMException('blocked', 'NotAllowedError'));
      });
      await rig.student.goto(`/lesson/${rig.lessonId}`);
      await expect(rig.student.getByTestId('camera-failure')).toContainText('Access was blocked');
      await expect(rig.student.getByTestId('mic-failure')).toContainText('Access was blocked');
      await joinTeacher(rig);
      await rig.student.getByTestId('join-lesson').click();
      await expectConnected(rig.student);
      await expectConnected(rig.teacher);
      // Receive-only: the student sees the teacher, the teacher gets no video from the student.
      await expectFramesFlowing(rig.student);
      expect(
        await rig.teacher
          .getByTestId('remote-video')
          .evaluate((v: HTMLVideoElement) => v.videoWidth),
      ).toBe(0);
      await expect
        .poll(() => number(rig.student, 'Data channel messages received'))
        .toBeGreaterThan(0);
    } finally {
      await closeRig(rig);
    }
  });

  test('shows a countdown before the room opens and links to it from the lessons page', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!, { startsInMin: 30 });
    try {
      await rig.student.goto(`/lesson/${rig.lessonId}`);
      await expect(rig.student.getByTestId('countdown')).toContainText('Starts in');
      await expect(rig.student.getByTestId('join-lesson')).toBeDisabled();
      await rig.student.goto('/app/lessons');
      await expect(rig.student.getByTestId('lesson-card')).toHaveCount(1);
      await expect(rig.student.getByTestId('join-room')).toHaveCount(0);

      await convexRun('devTools:shiftTestLesson', { lessonId: rig.lessonId, startsInMin: 5 });
      await rig.student.reload();
      await expect(rig.student.getByTestId('join-room')).toBeVisible();
      await rig.student.getByTestId('join-room').click();
      await expect(rig.student).toHaveURL(new RegExp(`/lesson/${rig.lessonId}`));
      await expect(rig.student.getByTestId('join-lesson')).toBeEnabled();
    } finally {
      await closeRig(rig);
    }
  });

  test('the room has no accessibility violations, light and dark, before and during the call', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!);
    try {
      for (const scheme of ['light', 'dark'] as const) {
        await rig.student.emulateMedia({ colorScheme: scheme });
        await rig.student.goto(`/lesson/${rig.lessonId}`);
        await expect(rig.student.getByTestId('join-lesson')).toBeEnabled({ timeout: 20_000 });
        await expect(rig.student.getByTestId('device-preview')).toBeVisible();
        await noAxeViolations(rig.student);
      }
      await joinBoth(rig);
      await expectConnected(rig.student);
      await expectFramesFlowing(rig.student);
      for (const scheme of ['light', 'dark'] as const) {
        await rig.student.emulateMedia({ colorScheme: scheme });
        await rig.student.getByText('Connection details').click();
        await noAxeViolations(rig.student);
        await rig.student.getByText('Connection details').click();
      }
      await rig.teacher.emulateMedia({ colorScheme: 'dark' });
      await noAxeViolations(rig.teacher);
    } finally {
      await closeRig(rig);
    }
  });

  test('sends signed-out visitors to sign in', async ({ browser, baseURL }) => {
    const context = await browser.newContext({ baseURL });
    const page = await context.newPage();
    await page.goto('/lesson/jd7000000000000000000000000');
    await expect(page).toHaveURL(/\/sign-in/);
    await context.close();
  });
});

test.describe('recording (container check, plan/09 M10)', () => {
  test.setTimeout(240_000);

  test('records 60 seconds of the lesson, finalizes it, and the file parses with video and audio', async ({
    browser,
    baseURL,
  }) => {
    const rig = await openRig(browser, baseURL!, { durationMin: 25 });
    try {
      await rig.teacherContext.addInitScript(installRecordingBridge);
      await joinBoth(rig);
      await expectConnected(rig.teacher);
      await expectConnected(rig.student);

      // It starts by itself when the call connects, and the student is told.
      const status = rig.teacher.getByTestId('recording-status');
      await expect(status).toHaveAttribute('data-status', 'recording', { timeout: 30_000 });
      await expect(rig.student.getByText('Recording', { exact: true })).toBeVisible({
        timeout: 15_000,
      });
      // The first frame's time reached the server (decision G5).
      await expect
        .poll(
          async () =>
            (
              (await convexRun('devTools:recordingInfo', { lessonId: rig.lessonId })) as {
                startedAt: number | null;
              } | null
            )?.startedAt ?? null,
          { timeout: 15_000 },
        )
        .not.toBeNull();

      // 60 seconds of lesson, with the layout changed once so the picture is not one still frame.
      await rig.teacher.getByTestId('layout-side_by_side').click();
      await rig.teacher.waitForTimeout(60_000);

      await rig.teacher.getByTestId('end-lesson').click();
      await rig.teacher.getByTestId('confirm-end').click();
      await expect(rig.teacher.getByTestId('call-ended')).toBeVisible();
      await expect(status).toHaveAttribute('data-status', 'saved', { timeout: 30_000 });
      expect(
        await rig.teacher.evaluate(() => (window as unknown as RecordingWindow).__rec.finalized),
      ).toBe(true);

      // What reached the "disk" is a fragmented MP4 that joins into a fast-start file.
      const fragmented = await recordedFile(rig.teacher);
      const target = new BufferTarget();
      const joined = await joinToFastStart([new BufferSource(fragmented)], target);
      const file = new Uint8Array(target.buffer!);
      const summary = await summarizeRecording(new BufferSource(file));

      expect(summary.video).toMatchObject({ width: 1280, height: 720 });
      expect(['avc', 'vp9', 'av1']).toContain(summary.video?.codec);
      expect(['aac', 'opus']).toContain(summary.audio?.codec);
      expect(summary.audio?.channels).toBeGreaterThanOrEqual(1);
      // About a minute: the studio was recording from the connection until End lesson.
      expect(summary.durationSec).toBeGreaterThan(55);
      expect(summary.durationSec).toBeLessThan(110);
      expect(joined.durationSec).toBeCloseTo(summary.durationSec, 0);
      expect(summary.video!.packets).toBeGreaterThan(55 * 10);
      expect(summary.audio!.packets).toBeGreaterThan(55 * 20);
      // The two tracks end together: a container-level check that audio and picture are in step.
      expect(Math.abs(summary.video!.endSec - summary.audio!.endSec)).toBeLessThan(1);
      expect(file.byteLength).toBeGreaterThan(200_000);
    } finally {
      await closeRig(rig);
    }
  });
});
