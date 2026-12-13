import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import type { DataChannelMessage } from '@videdoo/shared';
import {
  LessonPeer,
  applyVideoTier,
  createServerClock,
  startQualityMonitor,
  stopStream,
  useCallStore,
  type ServerClock,
} from '@videdoo/media';
import type { PeerEvent } from '@videdoo/media';
import { useAction, useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { errorCode } from '~/lib/errors';

export interface LocalDevices {
  /** Streams opened by the device check; null when the person went without. */
  mic: MediaStream | null;
  camera: MediaStream | null;
}

/** Tracks to send instead of the raw camera and microphone (the studio sends its program feed). */
export interface OutgoingTracks {
  video: MediaStreamTrack | null;
  audio: MediaStreamTrack | null;
}

type MessageListener = (message: DataChannelMessage) => void;

const PING_EVERY_MS = 5_000;

/**
 * The whole call for one lesson, for the student room and the studio (plan/05): join, ICE servers,
 * signaling over Convex, attendance pings and events, connection quality, audio only and rejoin.
 * Client-only state goes to the call store; server data stays in Convex queries.
 */
export function useLessonCall(lessonId: Id<'lessons'>) {
  const room = useQuery(api.calls.roomState, { lessonId });
  const joinRoom = useMutation(api.lessons.joinRoom);
  const sendSignal = useMutation(api.signals.send);
  const attendancePing = useMutation(api.attendance.ping);
  const attendanceLeave = useMutation(api.attendance.leave);
  const logEvent = useMutation(api.attendance.logEvent);
  const getCredentials = useAction(api.turn.credentials);

  const [clock, setClock] = useState<ServerClock | null>(null);
  const [joined, setJoined] = useState(false);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [sharing, setSharing] = useState(false);
  const peerRef = useRef<LessonPeer | null>(null);
  const devicesRef = useRef<LocalDevices>({ mic: null, camera: null });
  const screenRef = useRef<MediaStream | null>(null);
  const joinedRef = useRef(false);
  const listeners = useRef(new Set<MessageListener>());
  const store = useCallStore;

  // The offset is read once, from the first answer, so the timer agrees on both screens.
  if (room && !clock) setClock(createServerClock(room.serverNow));

  // Only signals from the newest handled one on come back (the peer drops repeats by id), so the
  // answer stays small however long the lesson runs.
  const [signalsAfter, setSignalsAfter] = useState(0);
  const signals = useQuery(
    api.signals.forMe,
    joined ? { lessonId, after: signalsAfter || undefined } : 'skip',
  );
  useEffect(() => {
    if (!signals || !peerRef.current) return;
    peerRef.current.handleSignals(signals);
    // Move `after` forward only once the peer has taken the signals. Doing it earlier (while
    // rendering, or before the peer exists) would drop an offer that arrived first for good.
    const newest = signals.reduce((max, signal) => Math.max(max, signal.createdAt), 0);
    // oxlint-disable-next-line react/set-state-in-effect -- the cursor follows what the peer handled
    if (newest > signalsAfter) setSignalsAfter(newest);
  }, [signals, signalsAfter]);

  const record = useCallback(
    (type: PeerEvent | 'audio_only_on' | 'audio_only_off') => {
      void logEvent({ lessonId, type }).catch(() => {});
    },
    [lessonId, logEvent],
  );

  const leave = useCallback(() => {
    if (!joinedRef.current) return;
    joinedRef.current = false;
    peerRef.current?.close();
    peerRef.current = null;
    stopStream(screenRef.current);
    screenRef.current = null;
    stopStream(devicesRef.current.mic);
    stopStream(devicesRef.current.camera);
    devicesRef.current = { mic: null, camera: null };
    void attendanceLeave({ lessonId }).catch(() => {});
    setJoined(false);
    setSharing(false);
    setLocalStream(null);
    store.getState().set({ link: 'closed', joined: false });
  }, [attendanceLeave, lessonId, store]);

  useEffect(() => () => leave(), [leave]);

  const join = useCallback(
    async (
      devices: LocalDevices,
      outgoing?: OutgoingTracks,
    ): Promise<{ ok: true } | { ok: false; code: string }> => {
      if (!room) return { ok: false, code: 'NOT_FOUND' };
      try {
        await joinRoom({ lessonId });
        const { iceServers } = await getCredentials({ lessonId });
        devicesRef.current = devices;
        const tracks = [
          ...(devices.camera?.getTracks() ?? []),
          ...(devices.mic?.getTracks() ?? []),
        ];
        setLocalStream(tracks.length > 0 ? new MediaStream(tracks) : null);
        const peer = new LessonPeer({
          role: room.side,
          iceServers: iceServers as RTCIceServer[],
          sendSignal: async (type, payload) => {
            await sendSignal({ lessonId, type, payload });
          },
          handlers: {
            onLinkState: (link) => store.getState().set({ link }),
            onChannelOpen: () =>
              store.setState((state) => ({ channelOpens: state.channelOpens + 1 })),
            onEvent: (event) => record(event),
            onMessage: (message) => {
              for (const listener of listeners.current) listener(message);
              const state = store.getState();
              store.setState({ messagesReceived: state.messagesReceived + 1 });
              if (message.type === 'ping' && message.reply) {
                store.setState({ channelRttMs: Math.max(0, Date.now() - message.at) });
              } else if (message.type === 'state') {
                store.setState({
                  recording: message.recording,
                  layout: message.layout,
                  screenShare: message.screenShare,
                  studentPen: message.studentPen,
                });
              }
            },
            onRemoteAudioOnly: (on) => store.getState().set({ remoteAudioOnly: on }),
            onRemoteStream: (stream) => setRemoteStream(stream),
          },
        });
        peerRef.current = peer;
        await peer.setLocalTracks({
          video: outgoing ? outgoing.video : (devices.camera?.getVideoTracks()[0] ?? null),
          audio: outgoing ? outgoing.audio : (devices.mic?.getAudioTracks()[0] ?? null),
        });
        store.getState().set({
          joined: true,
          link: 'connecting',
          micOn: Boolean(devices.mic),
          cameraOn: Boolean(devices.camera),
        });
        joinedRef.current = true;
        peer.start();
        setJoined(true);
        return { ok: true };
      } catch (error) {
        return { ok: false, code: errorCode(error) ?? 'UNKNOWN' };
      }
    },
    [room, joinRoom, lessonId, getCredentials, sendSignal, record, store],
  );

  // Attendance: ping when the link is up and every 30 s while it stays up.
  const link = useCallStore((s) => s.link);
  const pingEverySec = room?.pingIntervalSec;
  useEffect(() => {
    if (link !== 'connected' || !pingEverySec) return;
    void attendancePing({ lessonId }).catch(() => {});
    const timer = setInterval(
      () => void attendancePing({ lessonId }).catch(() => {}),
      pingEverySec * 1000,
    );
    return () => clearInterval(timer);
  }, [link, pingEverySec, attendancePing, lessonId]);

  // Quality, the data channel ping and the studio's state, while connected.
  useEffect(() => {
    const peer = peerRef.current;
    if (link !== 'connected' || !peer) return;
    const monitor = startQualityMonitor({
      getStats: () => peer.getStats(),
      onSample: (stats, level, tier) =>
        store.getState().set({
          quality: level,
          rttMs: stats.rttMs ?? null,
          lossRatio: stats.lossRatio ?? null,
          videoTier: tier,
          videoFramesDecoded: stats.videoFramesDecoded,
          audioPacketsReceived: stats.audioPacketsReceived,
        }),
      onTierChange: (tier) => {
        const sender = peer.videoSenderForTier;
        if (sender) void applyVideoTier(sender, tier).catch(() => {});
      },
      onSuggestAudioOnly: () => store.getState().set({ suggestAudioOnly: true }),
    });
    const sendPing = () => peer.send({ type: 'ping', at: Date.now() });
    sendPing();
    const timer = setInterval(sendPing, PING_EVERY_MS);
    return () => {
      monitor.stop();
      clearInterval(timer);
    };
  }, [link, store]);

  // The studio tells the room its state whenever the data channel opens, so a student who joins
  // late or rejoins sees the layout and the pen switch at once.
  const channelOpens = useCallStore((s) => s.channelOpens);
  useEffect(() => {
    const peer = peerRef.current;
    if (channelOpens === 0 || !peer || peer.role !== 'teacher') return;
    const { layout, screenShare, recording, studentPen } = store.getState();
    peer.send({ type: 'state', layout, screenShare, recording, studentPen });
  }, [channelOpens, store]);

  const setAudioOnly = useCallback(
    (on: boolean) => {
      const peer = peerRef.current;
      if (!peer) return;
      peer.setAudioOnly(on);
      store.getState().set({ audioOnly: on, suggestAudioOnly: false });
      record(on ? 'audio_only_on' : 'audio_only_off');
    },
    [record, store],
  );

  const rejoin = useCallback(async () => {
    await peerRef.current?.rejoin();
    store.getState().set({ suggestAudioOnly: false });
  }, [store]);

  const setMic = useCallback(
    (on: boolean) => {
      devicesRef.current.mic?.getAudioTracks().forEach((track) => (track.enabled = on));
      store.getState().set({ micOn: on });
    },
    [store],
  );

  const setCamera = useCallback(
    (on: boolean) => {
      devicesRef.current.camera?.getVideoTracks().forEach((track) => (track.enabled = on));
      store.getState().set({ cameraOn: on });
    },
    [store],
  );

  // Screen share (studio): the screen replaces the video track; stopping it brings the camera back.
  const stopShare = useCallback(async () => {
    stopStream(screenRef.current);
    screenRef.current = null;
    setSharing(false);
    await peerRef.current?.setLocalTracks({
      video: devicesRef.current.camera?.getVideoTracks()[0] ?? null,
    });
  }, []);

  const shareScreen = useCallback(async () => {
    if (!navigator.mediaDevices?.getDisplayMedia) return false;
    try {
      const stream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const track = stream.getVideoTracks()[0];
      if (!track) return false;
      screenRef.current = stream;
      track.addEventListener('ended', () => void stopShare());
      setSharing(true);
      await peerRef.current?.setLocalTracks({ video: track });
      return true;
    } catch {
      return false;
    }
  }, [stopShare]);

  const endLesson = useMutation(api.lessons.endLesson);

  /** Every data channel message the other side sends (slides, strokes, chat, state). */
  const subscribe = useCallback((listener: MessageListener) => {
    listeners.current.add(listener);
    return () => {
      listeners.current.delete(listener);
    };
  }, []);

  const send = useCallback(
    (message: Parameters<LessonPeer['send']>[0]) => peerRef.current?.send(message) ?? false,
    [],
  );

  const setOutgoing = useCallback(async (tracks: Partial<OutgoingTracks>) => {
    await peerRef.current?.setLocalTracks(tracks);
  }, []);

  return useMemo(
    () => ({
      room,
      clock,
      joined,
      join,
      leave,
      rejoin,
      setAudioOnly,
      setMic,
      setCamera,
      shareScreen,
      stopShare,
      sharing,
      endLesson,
      remoteStream,
      localStream,
      subscribe,
      send,
      setOutgoing,
    }),
    [
      room,
      clock,
      joined,
      join,
      leave,
      rejoin,
      setAudioOnly,
      setMic,
      setCamera,
      shareScreen,
      stopShare,
      sharing,
      endLesson,
      remoteStream,
      localStream,
      subscribe,
      send,
      setOutgoing,
    ],
  );
}
