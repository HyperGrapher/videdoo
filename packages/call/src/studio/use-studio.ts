import type { Id } from '@videdoo/backend/dataModel';
import {
  Compositor,
  ProgramAudio,
  StrokeInput,
  fitRect,
  planLayout,
  stopStream,
  toSlidePoint,
  useCallStore,
  type LayoutPreset,
  type SourceSettings,
  type VideoSourceName,
} from '@videdoo/media';
import {
  DATA_CHANNEL_VERSION,
  PointRateLimiter,
  StudentStrokeIds,
  acceptStudentMessage,
  boardDeckId,
  snapshotMessages,
  type BoardKind,
  type DataChannelMessage,
} from '@videdoo/shared';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { usePickScreen } from '../host';
import type { LocalDevices, OutgoingTracks, useLessonCall } from '../use-lesson-call';
import { inkSettings, initialInk, type InkChoice } from '../slides/ink-toolbar';
import { useDeck, type OpenDeck } from '../slides/use-deck';
import { useInkBoard } from '../slides/use-ink-board';
import { useRecording } from './use-recording';

type Call = ReturnType<typeof useLessonCall>;

const SIZE = { w: 1280, h: 720 };
const SCREEN_LAYOUTS = new Set<LayoutPreset>(['screen_face', 'screen_only']);

/**
 * The teacher's studio in a browser tab (plan/05): it builds the program feed from the camera, a
 * second camera, a screen and the open slide, and sends that feed and the mixed audio to the
 * student. It also owns the slides and the ink, and it is the authority for what the student may
 * draw (decision S1).
 */
export function useStudio(call: Call, lessonId: Id<'lessons'>, selfName: string) {
  const pickScreen = usePickScreen();
  const store = useCallStore;
  const layout = useCallStore((s) => s.layout) as LayoutPreset;
  const studentPen = useCallStore((s) => s.studentPen);
  const channelOpens = useCallStore((s) => s.channelOpens);

  const [compositor, setCompositor] = useState<Compositor | null>(null);
  const programRef = useRef<ProgramAudio | null>(null);
  const devicesRef = useRef<LocalDevices>({ mic: null, camera: null });
  const screenRef = useRef<MediaStream | null>(null);
  const camera2Ref = useRef<MediaStream | null>(null);
  const [hasCamera, setHasCamera] = useState(false);
  const [screenOn, setScreenOn] = useState(false);
  const [camera2On, setCamera2On] = useState(false);
  const [shareFailed, setShareFailed] = useState(false);
  const [settings, setSettings] = useState<Record<'camera' | 'camera2', SourceSettings>>({
    camera: {},
    camera2: {},
  });

  const [open, setOpen] = useState<OpenDeck | null>(null);
  const ink = useInkBoard();
  const view = useDeck(lessonId, open);
  const [inkChoice, setInkChoice] = useState<InkChoice>(() => initialInk('teacher'));
  const inkChoiceRef = useRef(inkChoice);
  const mine = useRef<{ id: string; page: number }[]>([]);
  const limiter = useRef(new PointRateLimiter());
  // The stroke ids the student began: later points and ends only continue those.
  const studentStrokes = useRef(new StudentStrokeIds((id) => ink.board.has(id)));

  // --- What is available and what fills the main area ---
  const have = useMemo(
    () => ({
      slide: Boolean(open && view.bitmap),
      camera: hasCamera,
      camera2: camera2On,
      screen: screenOn,
    }),
    [open, view.bitmap, camera2On, screenOn, hasCamera],
  );
  const plan = useMemo(() => planLayout(layout, SIZE, have), [layout, have]);
  const drawingSurface = plan.main.source === 'slide';
  const page = open?.page ?? 1;

  const planRef = useRef({ plan, drawingSurface, page, studentPen });
  useEffect(() => {
    planRef.current = { plan, drawingSurface, page, studentPen };
    inkChoiceRef.current = inkChoice;
  }, [plan, drawingSurface, page, studentPen, inkChoice]);

  // --- Sending to the student and the program feed ---
  const {
    send: sendToStudent,
    subscribe,
    setOutgoing: setOutgoingTracks,
    remoteStream: studentStream,
  } = call;
  const { apply: applyInk, board } = ink;

  const emit = useCallback(
    (message: DataChannelMessage) => {
      applyInk(message);
      compositor?.applyMessage(message);
      sendToStudent(message);
    },
    [applyInk, compositor, sendToStudent],
  );

  const sendState = useCallback(
    (
      patch: Partial<{
        layout: string;
        screenShare: boolean;
        studentPen: boolean;
        recording: boolean;
      }> = {},
    ) => {
      const state = store.getState();
      store.getState().set(patch);
      const next = { ...state, ...patch };
      sendToStudent({
        type: 'state',
        layout: next.layout,
        screenShare: next.screenShare,
        recording: next.recording,
        studentPen: next.studentPen,
      });
    },
    [sendToStudent, store],
  );

  // --- Start and stop (the click that joins is the user gesture) ---
  const start = useCallback(
    async (devices: LocalDevices): Promise<OutgoingTracks> => {
      devicesRef.current = devices;
      setHasCamera(Boolean(devices.camera?.getVideoTracks()[0]));
      const program = new ProgramAudio();
      await program.resume();
      program.setMic(devices.mic);
      programRef.current = program;
      const next = new Compositor({ width: SIZE.w, height: SIZE.h });
      next.setPlaceholder(selfName, null);
      next.setSource('camera', devices.camera?.getVideoTracks()[0] ?? null);
      next.setLayout(store.getState().layout as LayoutPreset);
      setCompositor(next);
      return { video: next.track, audio: program.programTrack };
    },
    [selfName, store],
  );

  const stop = useCallback(() => {
    stopStream(screenRef.current);
    stopStream(camera2Ref.current);
    screenRef.current = null;
    camera2Ref.current = null;
    programRef.current?.dispose();
    programRef.current = null;
    setCompositor((current) => {
      current?.dispose();
      return null;
    });
    setScreenOn(false);
    setCamera2On(false);
    setHasCamera(false);
    store.getState().set({
      screenShare: false,
      studentPen: false,
      layout: 'face_only',
      programFrames: 0,
      programInk: 0,
    });
  }, [store]);

  const joined = call.joined;
  // Leaving the call (ended, closed, left) releases the compositor, the audio mix and the screen.
  useEffect(() => {
    // oxlint-disable-next-line react/set-state-in-effect
    if (!joined) stop();
  }, [joined, stop]);
  useEffect(() => () => stop(), [stop]);

  // The student's voice goes into the recording mix (M10 records it).
  useEffect(() => {
    programRef.current?.setStudentAudio(studentStream);
  }, [studentStream]);

  // Recording (desktop app only): starts when the call connects, stops when the teacher leaves.
  const recordingTrack = useCallback(() => programRef.current?.recordingTrack ?? null, []);
  const announceRecording = useCallback(
    (recording: boolean) => sendState({ recording }),
    [sendState],
  );
  useRecording({
    lessonId,
    joined,
    compositor,
    recordingTrack,
    announce: announceRecording,
  });

  // The numbers of the program feed, for the connection details (and for checking the feed by hand).
  useEffect(() => {
    if (!compositor) return;
    const timer = setInterval(() => {
      void compositor.stats().then((stats) => {
        store.getState().set({ programFrames: stats.framesDrawn, programInk: stats.inkStrokes });
      });
    }, 1000);
    return () => clearInterval(timer);
  }, [compositor, store]);

  // --- Layout, sources and camera settings ---
  const setLayout = useCallback(
    (preset: LayoutPreset) => {
      compositor?.setLayout(preset);
      sendState({ layout: preset });
    },
    [compositor, sendState],
  );

  const stopShare = useCallback(() => {
    if (!screenRef.current) return;
    stopStream(screenRef.current);
    screenRef.current = null;
    compositor?.setSource('screen', null);
    programRef.current?.setSystemAudio(null);
    setScreenOn(false);
    const back: LayoutPreset = SCREEN_LAYOUTS.has(store.getState().layout as LayoutPreset)
      ? 'face_only'
      : (store.getState().layout as LayoutPreset);
    compositor?.setLayout(back);
    sendState({ layout: back, screenShare: false });
  }, [compositor, sendState, store]);
  const shareScreen = useCallback(async () => {
    if (!compositor || !navigator.mediaDevices?.getDisplayMedia) return;
    setShareFailed(false);
    try {
      // The desktop app opens its own picker first; cancelling it is not a failure.
      if (pickScreen && !(await pickScreen())) return;
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true, audio: true });
      const track = stream.getVideoTracks()[0];
      if (!track) throw new Error('no track');
      screenRef.current = stream;
      compositor.setSource('screen', track);
      programRef.current?.setSystemAudio(stream);
      track.addEventListener('ended', () => stopShare());
      setScreenOn(true);
      compositor.setLayout('screen_face');
      sendState({ layout: 'screen_face', screenShare: true, studentPen: false });
    } catch {
      setShareFailed(true);
    }
  }, [compositor, pickScreen, sendState, stopShare]);

  const toggleCamera2 = useCallback(async () => {
    if (!compositor) return;
    if (camera2Ref.current) {
      stopStream(camera2Ref.current);
      camera2Ref.current = null;
      compositor.setSource('camera2', null);
      setCamera2On(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true });
      camera2Ref.current = stream;
      compositor.setSource('camera2', stream.getVideoTracks()[0] ?? null);
      setCamera2On(true);
    } catch {
      setCamera2On(false);
    }
  }, [compositor]);

  const setCameraSettings = useCallback(
    (name: 'camera' | 'camera2', patch: SourceSettings) => {
      setSettings((current) => {
        const next = { ...current[name], ...patch };
        compositor?.setSourceSettings(name as VideoSourceName, next);
        return { ...current, [name]: next };
      });
    },
    [compositor],
  );

  // --- Slides ---
  // The program feed draws the slide itself; it gets its own copy of the page bitmap.
  const bitmap = view.bitmap;
  useEffect(() => {
    if (!compositor) return;
    if (!bitmap || !open) {
      compositor.setSlide(null);
      return;
    }
    let cancelled = false;
    void createImageBitmap(bitmap).then((copy) => {
      if (cancelled) copy.close();
      else compositor.setSlide(copy);
    });
    return () => {
      cancelled = true;
    };
  }, [compositor, bitmap, open]);

  const openDeck = useCallback(
    (deckId: string, pageCount: number, startPage = 1) => {
      mine.current = [];
      setOpen({ deckId, page: startPage, pageCount });
      emit({
        v: DATA_CHANNEL_VERSION,
        type: 'slide.open',
        deckId,
        page: startPage,
        pageCount,
      });
      // A deck on show is what the main area is for: switch to it unless a screen is shared.
      if (!screenOn && layout !== 'slides_face' && layout !== 'side_by_side') {
        setLayout('slides_face');
      }
    },
    [emit, layout, screenOn, setLayout],
  );

  const openBoard = useCallback((kind: BoardKind) => openDeck(boardDeckId(kind), 1), [openDeck]);

  const closeDeck = useCallback(() => {
    setOpen(null);
    compositor?.setSlide(null);
  }, [compositor]);

  const goToPage = useCallback(
    (next: number) => {
      if (!open) return;
      const target = Math.min(Math.max(1, next), open.pageCount);
      if (target === open.page) return;
      setOpen({ ...open, page: target });
      emit({ v: DATA_CHANNEL_VERSION, type: 'slide.page', page: target });
    },
    [open, emit],
  );

  /** Boards grow by one page; the student's room learns the new count from `slide.open`. */
  const newPage = useCallback(() => {
    if (!open || !open.deckId.startsWith('board:')) return;
    const next = open.pageCount + 1;
    setOpen({ ...open, page: next, pageCount: next });
    emit({
      v: DATA_CHANNEL_VERSION,
      type: 'slide.open',
      deckId: open.deckId,
      page: next,
      pageCount: next,
    });
  }, [open, emit]);

  // --- Drawing: the teacher draws on the program preview (positions map into the slide rect) ---
  const emitRef = useRef<(message: DataChannelMessage) => void>(() => {});
  useEffect(() => {
    emitRef.current = emit;
  }, [emit]);
  const inputRef = useRef<StrokeInput | null>(null);

  const slideRect = useCallback(() => {
    const current = planRef.current;
    if (!bitmap) return null;
    return fitRect({ w: bitmap.width, h: bitmap.height }, current.plan.main.rect);
  }, [bitmap]);

  /** `x` and `y` are positions on the program canvas in canvas pixels. */
  const onProgramPointer = useCallback(
    (phase: 'down' | 'move' | 'up', x: number, y: number, pressure: number) => {
      const current = planRef.current;
      if (!current.drawingSurface) return;
      inputRef.current ??= new StrokeInput('teacher', (message) => emitRef.current(message));
      const input = inputRef.current;
      const rect = slideRect();
      if (!rect) return;
      if (phase === 'up') {
        input.end();
        return;
      }
      const at = toSlidePoint({ x, y }, rect);
      if (!at) {
        if (phase === 'move') input.end();
        return;
      }
      const point: [number, number, number, number] = [at.x, at.y, pressure, Date.now()];
      if (phase === 'down') {
        const choice = inkChoiceRef.current;
        const id = input.begin(inkSettings(choice), point, current.page);
        if (choice.tool !== 'eraser') mine.current.push({ id, page: current.page });
      } else {
        input.move(point);
      }
    },
    [slideRect],
  );

  const undo = useCallback(() => {
    const last = mine.current.pop();
    if (!last) return;
    emit({ v: DATA_CHANNEL_VERSION, type: 'stroke.undo', author: 'teacher', id: last.id });
  }, [emit]);

  const clearPage = useCallback(() => {
    mine.current = mine.current.filter((entry) => entry.page !== page);
    emit({ v: DATA_CHANNEL_VERSION, type: 'stroke.clear', page, scope: 'all' });
  }, [emit, page]);

  const clearStudentInk = useCallback(() => {
    emit({ v: DATA_CHANNEL_VERSION, type: 'stroke.clear', page, scope: 'student' });
  }, [emit, page]);

  const setStudentPen = useCallback(
    (on: boolean) => {
      sendState({ studentPen: on });
    },
    [sendState],
  );

  // The student's strokes pass the gate: switch on, a slide as the main source, the right page,
  // not too fast. Anything else is dropped here.
  useEffect(
    () =>
      subscribe((message) => {
        if (!message.type.startsWith('stroke.')) return;
        const current = planRef.current;
        const ok = acceptStudentMessage(
          message,
          {
            allowed: current.studentPen,
            drawingSurface: current.drawingSurface,
            page: current.page,
          },
          limiter.current,
          Date.now(),
          studentStrokes.current,
        );
        if (!ok) return;
        applyInk(message);
        compositor?.applyMessage(message);
      }),
    [subscribe, applyInk, compositor],
  );

  // When the student joins or rejoins, they get the deck, the page and the ink of every page.
  useEffect(() => {
    if (channelOpens === 0 || !open) return;
    sendToStudent({
      type: 'slide.open',
      deckId: open.deckId,
      page: open.page,
      pageCount: open.pageCount,
    });
    for (let p = 1; p <= open.pageCount; p += 1) {
      for (const message of snapshotMessages(board.strokes(p), p)) sendToStudent(message);
    }
    // Only when the channel opens; later changes are sent as they happen.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [channelOpens]);

  // The studio keeps the pen off while a screen is shared or no slide is the main source.
  const penAvailable = drawingSurface && !screenOn;

  // --- Keys: 1-6 layouts, P student pen, arrows change page ---
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (!compositor || event.ctrlKey || event.metaKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (
        target &&
        (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))
      ) {
        return;
      }
      const presets: LayoutPreset[] = [
        'slides_face',
        'screen_face',
        'notebook_face',
        'face_only',
        'side_by_side',
        'screen_only',
      ];
      const digit = Number(event.key);
      if (digit >= 1 && digit <= 6) {
        setLayout(presets[digit - 1]!);
      } else if (event.key.toLowerCase() === 'p') {
        setStudentPen(!store.getState().studentPen);
      } else if (event.key === 'ArrowRight') {
        goToPage(page + 1);
      } else if (event.key === 'ArrowLeft') {
        goToPage(page - 1);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [compositor, setLayout, setStudentPen, goToPage, page, store]);

  return {
    start,
    stop,
    compositor,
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
    open,
    deck: view,
    ink,
    inkChoice,
    setInkChoice,
    openDeck,
    openBoard,
    closeDeck,
    goToPage,
    newPage,
    onProgramPointer,
    undo,
    clearPage,
    clearStudentInk,
    studentPen,
    setStudentPen,
    penAvailable,
    drawingSurface,
    studentStream,
    setOutgoingTracks,
  };
}

export type Studio = ReturnType<typeof useStudio>;
