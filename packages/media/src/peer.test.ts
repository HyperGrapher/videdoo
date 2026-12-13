import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseDataChannelMessage } from '@videdoo/shared';
import { LessonPeer, type IncomingSignal, type PeerEvent, type SignalType } from './peer';

class FakeChannel {
  readyState = 'open';
  onmessage: ((event: { data: unknown }) => void) | null = null;
  sent: string[] = [];
  send(data: string) {
    this.sent.push(data);
  }
}

class FakeSender {
  track: unknown = undefined;
  replaced: unknown[] = [];
  async replaceTrack(track: unknown) {
    this.track = track;
    this.replaced.push(track);
  }
}

let created: FakePeerConnection[] = [];

class FakePeerConnection {
  signalingState = 'stable';
  iceConnectionState = 'new';
  localDescription: { type: string; sdp: string; toJSON: () => unknown } | null = null;
  remoteDescription: unknown = null;
  onicecandidate: ((event: { candidate: unknown }) => void) | null = null;
  ontrack: unknown = null;
  oniceconnectionstatechange: (() => void) | null = null;
  onnegotiationneeded: (() => void) | null = null;
  channel = new FakeChannel();
  transceivers: {
    sender: FakeSender;
    direction: string;
    receiver: { track: { kind: string } };
  }[] = [];
  get senders() {
    return this.transceivers.map((transceiver) => transceiver.sender);
  }
  candidates: unknown[] = [];
  restartIce = vi.fn();
  closed = false;
  constructor(readonly config: unknown) {
    created.push(this);
  }
  private needed = false;
  getTransceivers() {
    return this.transceivers;
  }
  addTransceiver(kind: string) {
    const sender = new FakeSender();
    this.transceivers.push({ sender, direction: 'sendrecv', receiver: { track: { kind } } });
    // Like a browser, one "negotiation needed" event however many transceivers were added.
    if (!this.needed) {
      this.needed = true;
      queueMicrotask(() => {
        this.needed = false;
        this.onnegotiationneeded?.();
      });
    }
    return { sender };
  }
  createDataChannel() {
    return this.channel;
  }
  async setLocalDescription() {
    const type = this.signalingState === 'have-remote-offer' ? 'answer' : 'offer';
    const description = { type, sdp: `sdp-${created.indexOf(this)}-${type}` };
    this.localDescription = { ...description, toJSON: () => description };
    this.signalingState = type === 'offer' ? 'have-local-offer' : 'stable';
  }
  async setRemoteDescription(description: { type: string }) {
    this.remoteDescription = description;
    // Like a browser: an offer brings its own transceivers, and only the offer's are used.
    if (
      description.type === 'offer' &&
      this.transceivers.every((t) => t.direction !== 'recvonly')
    ) {
      for (const kind of ['video', 'audio']) {
        this.transceivers.push({
          sender: new FakeSender(),
          direction: 'recvonly',
          receiver: { track: { kind } },
        });
      }
    }
    this.signalingState = description.type === 'offer' ? 'have-remote-offer' : 'stable';
  }
  async addIceCandidate(candidate: unknown) {
    this.candidates.push(candidate);
  }
  close() {
    this.closed = true;
  }
  ice(state: string) {
    this.iceConnectionState = state;
    this.oniceconnectionstatechange?.();
  }
}

interface Side {
  peer: LessonPeer;
  sent: { type: SignalType; payload: string }[];
  events: PeerEvent[];
  links: string[];
  messages: unknown[];
  remoteAudioOnly: boolean[];
  pc: () => FakePeerConnection;
}

let nextId = 0;
const inboxes: Record<'teacher' | 'student', IncomingSignal[]> = { teacher: [], student: [] };

function makeSide(role: 'teacher' | 'student', prefix: string): Side {
  const side: Side = {
    sent: [],
    events: [],
    links: [],
    messages: [],
    remoteAudioOnly: [],
    peer: undefined as unknown as LessonPeer,
    pc: () => created.filter((connection) => !connection.closed).at(-1)!,
  };
  let counter = 0;
  const own = new Set<FakePeerConnection>();
  side.peer = new LessonPeer({
    role,
    iceServers: [],
    newSessionId: () => `${prefix}${++counter}`,
    createConnection: (config) => {
      const connection = new FakePeerConnection(config);
      own.add(connection);
      return connection as unknown as RTCPeerConnection;
    },
    sendSignal: async (type, payload) => {
      side.sent.push({ type, payload });
      inboxes[role === 'teacher' ? 'student' : 'teacher'].push({
        id: `sig-${++nextId}`,
        type,
        payload,
      });
    },
    handlers: {
      onLinkState: (state) => side.links.push(state),
      onEvent: (event) => side.events.push(event),
      onMessage: (message) => side.messages.push(message),
      onRemoteAudioOnly: (on) => side.remoteAudioOnly.push(on),
    },
  });
  side.pc = () => [...own].filter((connection) => !connection.closed).at(-1)!;
  return side;
}

async function settle() {
  for (let i = 0; i < 30; i++) await Promise.resolve();
}

/** Hands each side the signals waiting for it, until nothing more is sent. */
async function deliver(teacher: Side, student: Side) {
  for (let round = 0; round < 8; round++) {
    await settle();
    // A peer that has not started yet leaves its signals waiting, like the table does.
    const toTeacher = teacher.peer.linkState === 'idle' ? [] : inboxes.teacher.splice(0);
    const toStudent = student.peer.linkState === 'idle' ? [] : inboxes.student.splice(0);
    if (toTeacher.length === 0 && toStudent.length === 0) return;
    teacher.peer.handleSignals(toTeacher);
    student.peer.handleSignals(toStudent);
  }
}

function envelope(side: Side, type: SignalType) {
  return side.sent
    .filter((signal) => signal.type === type)
    .map((signal) => JSON.parse(signal.payload) as { s: string; t: string | null; d: unknown });
}

let teacher: Side;
let student: Side;

beforeEach(() => {
  vi.useFakeTimers();
  created = [];
  nextId = 0;
  inboxes.teacher = [];
  inboxes.student = [];
  teacher = makeSide('teacher', 'T');
  student = makeSide('student', 'S');
});
afterEach(() => vi.useRealTimers());

async function connect() {
  teacher.peer.start();
  student.peer.start();
  await deliver(teacher, student);
  teacher.pc().ice('connected');
  student.pc().ice('connected');
}

describe('connecting', () => {
  it('has the teacher offer and the student answer, with fixed transceivers', async () => {
    await connect();
    expect(envelope(teacher, 'offer')).toHaveLength(1);
    expect(envelope(student, 'offer')).toHaveLength(0);
    expect(envelope(student, 'answer')).toHaveLength(1);
    expect(teacher.pc().senders).toHaveLength(2);
    expect(student.pc().senders).toHaveLength(2);
    expect(teacher.peer.linkState).toBe('connected');
    expect(student.peer.linkState).toBe('connected');
    expect(teacher.events).toEqual(['ice_connected']);
    expect(student.events).toEqual(['ice_connected']);
    expect(student.pc().remoteDescription).toMatchObject({ type: 'offer' });
    expect(teacher.pc().remoteDescription).toMatchObject({ type: 'answer' });
  });

  it('answers on the offer transceivers, sending both ways', async () => {
    await connect();
    // The student adds none of its own: it takes the offer's and turns them to sendrecv.
    expect(student.pc().transceivers.map((t) => t.direction)).toEqual(['sendrecv', 'sendrecv']);
    expect(student.pc().transceivers.map((t) => t.receiver.track.kind)).toEqual(['video', 'audio']);
  });

  it('answers the offer it finds when the student arrives later', async () => {
    teacher.peer.start();
    await deliver(teacher, student);
    expect(envelope(teacher, 'offer')).toHaveLength(1);
    student.peer.start();
    await deliver(teacher, student);
    // The teacher kept its first offer instead of starting over when the student said ready.
    expect(envelope(teacher, 'offer')).toHaveLength(1);
    expect(envelope(student, 'answer')).toHaveLength(1);
    expect(teacher.pc().remoteDescription).toMatchObject({ type: 'answer' });
  });

  it('adds candidates of the current session and drops those of another', async () => {
    await connect();
    const offer = envelope(teacher, 'offer')[0]!;
    student.peer.handleSignals([
      {
        id: 'x1',
        type: 'candidate',
        payload: JSON.stringify({ s: offer.s, t: null, d: { candidate: 'live' } }),
      },
      {
        id: 'x2',
        type: 'candidate',
        payload: JSON.stringify({ s: 'OLD', t: null, d: { candidate: 'stale' } }),
      },
      {
        id: 'x3',
        type: 'candidate',
        payload: JSON.stringify({ s: offer.s, t: 'someone-else', d: { candidate: 'not mine' } }),
      },
    ]);
    await settle();
    expect(student.pc().candidates).toEqual([{ candidate: 'live' }]);
  });

  it('ignores a signal id it has already handled', async () => {
    teacher.peer.start();
    await settle();
    const signal: IncomingSignal = {
      id: 'dup',
      type: 'ready',
      payload: JSON.stringify({ s: 'S1', t: null, d: null }),
    };
    teacher.peer.handleSignals([signal, signal]);
    await settle();
    expect(created).toHaveLength(1);
  });

  it('ignores garbage payloads', async () => {
    teacher.peer.start();
    teacher.peer.handleSignals([{ id: 'g', type: 'offer', payload: 'not json' }]);
    await settle();
    expect(created).toHaveLength(1);
  });
});

describe('sessions', () => {
  it('starts over when the student reloads and comes back with a new session', async () => {
    await connect();
    const first = teacher.pc();
    const reloaded = makeSide('student', 'R');
    reloaded.peer.start();
    // The reloaded student sends ready; the old student's signals are still in the table.
    await deliver(teacher, reloaded);
    expect(first.closed).toBe(true);
    expect(envelope(teacher, 'offer')).toHaveLength(2);
    expect(envelope(reloaded, 'answer')).toHaveLength(1);
    expect(teacher.pc().remoteDescription).toMatchObject({ type: 'answer' });
  });

  it('replaces the student connection when the teacher comes back with a new offer', async () => {
    await connect();
    const before = student.pc();
    const reloaded = makeSide('teacher', 'N');
    reloaded.peer.start();
    await deliver(reloaded, student);
    expect(before.closed).toBe(true);
    expect(student.pc()).not.toBe(before);
    expect(envelope(student, 'answer').at(-1)?.t).toBe('N1');
  });

  it('drops an answer meant for a dead session of the teacher', async () => {
    teacher.peer.start();
    await settle();
    teacher.peer.handleSignals([
      {
        id: 'a1',
        type: 'answer',
        payload: JSON.stringify({ s: 'S9', t: 'T0', d: { type: 'answer', sdp: 'x' } }),
      },
    ]);
    await settle();
    expect(teacher.pc().remoteDescription).toBeNull();
  });

  it('lets the polite student take the teacher offer in a collision and ignores the reverse', async () => {
    teacher.peer.start();
    student.peer.start();
    await settle();
    // Both are mid-offer: put the student in have-local-offer and deliver the teacher's offer.
    student.pc().signalingState = 'have-local-offer';
    const offer = envelope(teacher, 'offer')[0]!;
    student.peer.handleSignals([
      { id: 'o', type: 'offer', payload: JSON.stringify({ s: offer.s, t: null, d: offer.d }) },
    ]);
    await settle();
    expect(student.pc().remoteDescription).toMatchObject({ type: 'offer' });
    expect(envelope(student, 'answer')).toHaveLength(1);

    // The impolite teacher ignores an offer that arrives while it has its own pending.
    teacher.pc().signalingState = 'have-local-offer';
    teacher.peer.handleSignals([
      {
        id: 'o2',
        type: 'offer',
        payload: JSON.stringify({ s: 'S1', t: null, d: { type: 'offer', sdp: 'theirs' } }),
      },
    ]);
    await settle();
    expect(teacher.pc().remoteDescription).toBeNull();
  });
});

describe('reconnecting', () => {
  it('has the teacher restart ICE after 5 s disconnected, and not the student', async () => {
    await connect();
    teacher.pc().ice('disconnected');
    student.pc().ice('disconnected');
    expect(teacher.peer.linkState).toBe('reconnecting');
    expect(teacher.events).toEqual(['ice_connected', 'ice_disconnected']);
    await vi.advanceTimersByTimeAsync(4_900);
    expect(teacher.pc().restartIce).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(200);
    expect(teacher.pc().restartIce).toHaveBeenCalledTimes(1);
    expect(student.pc().restartIce).not.toHaveBeenCalled();
    await settle();
    expect(envelope(teacher, 'offer')).toHaveLength(2); // the restart offer
  });

  it('cancels the restart when the connection comes back by itself', async () => {
    await connect();
    teacher.pc().ice('disconnected');
    await vi.advanceTimersByTimeAsync(3_000);
    teacher.pc().ice('connected');
    await vi.advanceTimersByTimeAsync(20_000);
    expect(teacher.pc().restartIce).not.toHaveBeenCalled();
    expect(teacher.peer.linkState).toBe('connected');
    expect(teacher.events).toEqual(['ice_connected', 'ice_disconnected', 'ice_connected']);
  });

  it('restarts at once on failed, and reports failed after 15 s so the UI can offer Rejoin', async () => {
    await connect();
    teacher.pc().ice('failed');
    await vi.advanceTimersByTimeAsync(1);
    expect(teacher.pc().restartIce).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(15_000);
    expect(teacher.peer.linkState).toBe('failed');
    expect(teacher.links).toContain('failed');
  });
});

describe('rejoin', () => {
  it('builds a new connection with a new session and tells the other side', async () => {
    await connect();
    const first = student.pc();
    await student.peer.rejoin();
    await deliver(teacher, student);
    expect(first.closed).toBe(true);
    expect(student.events).toContain('rejoin');
    expect(envelope(student, 'bye')).toHaveLength(1);
    expect(envelope(student, 'ready').map((item) => item.s)).toEqual(['S1', 'S2']);
    expect(envelope(teacher, 'offer').length).toBeGreaterThanOrEqual(2);
    expect(student.pc().remoteDescription).toMatchObject({ type: 'offer' });
  });

  it('works from the teacher side too', async () => {
    await connect();
    await teacher.peer.rejoin();
    await deliver(teacher, student);
    expect(envelope(teacher, 'offer').map((item) => item.s)).toContain('T2');
    expect(student.pc().remoteDescription).toMatchObject({ type: 'offer' });
  });
});

describe('tracks and audio only', () => {
  const video = { kind: 'video' } as unknown as MediaStreamTrack;
  const audio = { kind: 'audio' } as unknown as MediaStreamTrack;

  it('attaches devices with replaceTrack and keeps them through a rejoin', async () => {
    await connect();
    await student.peer.setLocalTracks({ video, audio });
    expect(student.pc().senders[0]?.track).toBe(video);
    expect(student.pc().senders[1]?.track).toBe(audio);
    await student.peer.rejoin();
    // The new connection takes the transceivers of the teacher's new offer, then attaches again.
    await deliver(teacher, student);
    expect(student.pc().senders[0]?.track).toBe(video);
    expect(student.pc().senders[1]?.track).toBe(audio);
  });

  it('stops video in both directions and tells the other side', async () => {
    await connect();
    await teacher.peer.setLocalTracks({ video, audio });
    await student.peer.setLocalTracks({ video, audio });
    student.peer.setAudioOnly(true);
    expect(parseDataChannelMessage(student.pc().channel.sent.at(-1))).toMatchObject({
      type: 'quality',
      mode: 'audio_only',
    });
    await settle();
    expect(student.pc().senders[0]?.track).toBeNull();
    expect(student.pc().senders[1]?.track).toBe(audio);
    // The teacher receives the message and stops sending the program feed to this student.
    teacher.pc().channel.onmessage?.({ data: student.pc().channel.sent.at(-1) });
    await settle();
    expect(teacher.pc().senders[0]?.track).toBeNull();
    expect(teacher.pc().senders[1]?.track).toBe(audio);
    expect(teacher.remoteAudioOnly).toEqual([true]);
    expect(teacher.peer.audioOnly).toBe(true);

    student.peer.setAudioOnly(false);
    teacher.pc().channel.onmessage?.({ data: student.pc().channel.sent.at(-1) });
    await settle();
    expect(student.pc().senders[0]?.track).toBe(video);
    expect(teacher.pc().senders[0]?.track).toBe(video);
    expect(teacher.peer.audioOnly).toBe(false);
  });

  it('keeps audio only through a rejoin', async () => {
    await connect();
    await student.peer.setLocalTracks({ video, audio });
    student.peer.setAudioOnly(true);
    await student.peer.rejoin();
    await deliver(teacher, student);
    expect(student.pc().senders[0]?.track).toBeNull();
    expect(student.peer.audioOnly).toBe(true);
  });
});

describe('data channel', () => {
  it('sends messages with the version, once the channel is open', async () => {
    await connect();
    expect(student.peer.send({ type: 'ping', at: 5 })).toBe(true);
    expect(parseDataChannelMessage(student.pc().channel.sent.at(-1))).toEqual({
      v: 1,
      type: 'ping',
      at: 5,
    });
    student.pc().channel.readyState = 'connecting';
    expect(student.peer.send({ type: 'ping', at: 6 })).toBe(false);
  });

  it('answers a ping and hands every message to the app', async () => {
    await connect();
    teacher.pc().channel.onmessage?.({ data: JSON.stringify({ v: 1, type: 'ping', at: 9 }) });
    expect(parseDataChannelMessage(teacher.pc().channel.sent.at(-1))).toEqual({
      v: 1,
      type: 'ping',
      at: 9,
      reply: true,
    });
    expect(teacher.messages).toHaveLength(1);
    // A reply is not answered again, and malformed input is dropped.
    teacher.pc().channel.onmessage?.({
      data: JSON.stringify({ v: 1, type: 'ping', at: 9, reply: true }),
    });
    teacher.pc().channel.onmessage?.({ data: 'garbage' });
    expect(teacher.pc().channel.sent).toHaveLength(1);
    expect(teacher.messages).toHaveLength(2);
  });
});

describe('closing', () => {
  it('says bye and ignores later signals', async () => {
    await connect();
    student.peer.close();
    await settle();
    expect(envelope(student, 'bye')).toHaveLength(1);
    expect(student.peer.linkState).toBe('closed');
    student.peer.handleSignals([
      {
        id: 'late',
        type: 'offer',
        payload: JSON.stringify({ s: 'T1', t: null, d: { type: 'offer' } }),
      },
    ]);
    await settle();
    expect(created.filter((connection) => !connection.closed && connection.config)).toHaveLength(1);
  });
});
