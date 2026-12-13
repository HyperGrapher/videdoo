import {
  DATA_CHANNEL_LABEL,
  DATA_CHANNEL_VERSION,
  ICE_RESTART_AFTER_MS,
  REJOIN_AFTER_MS,
  encodeDataChannelMessage,
  parseDataChannelMessage,
  type DataChannelMessage,
  type LessonSide,
} from '@videdoo/shared';

/**
 * One peer connection between the teacher studio and the student browser (plan/05 "Connection").
 *
 * - **Perfect negotiation**: the teacher is impolite, the student polite. The fixed transceivers
 *   (one video, one audio, both directions) never need renegotiating when a device changes
 *   (`replaceTrack`), so in practice the teacher is the only side that offers.
 * - **Sessions**: every connection has a random session id carried in each signal. A signal for a
 *   dead session (a reloaded tab, an old offer left in the table) is dropped, and an offer from a
 *   new remote session replaces the connection, so a reload on either side recovers.
 * - **Reconnect**: the impolite side restarts ICE when the connection has been `disconnected` for
 *   5 s. If nothing helps within 15 s the link reports `failed` and the UI offers **Rejoin**.
 * - **Audio only** (decision G2): either side can stop video in both directions; slides and the data
 *   channel keep working.
 */
type DistributiveOmit<T, K extends PropertyKey> = T extends unknown ? Omit<T, K> : never;

export type SignalType = 'offer' | 'answer' | 'candidate' | 'bye' | 'ready';

export interface IncomingSignal {
  id: string;
  type: SignalType;
  payload: string;
}

export type LinkState = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'failed' | 'closed';

export type PeerEvent = 'ice_connected' | 'ice_disconnected' | 'rejoin';

export interface PeerHandlers {
  onLinkState?: (state: LinkState) => void;
  onMessage?: (message: DataChannelMessage) => void;
  /** The data channel opened (on every new connection): the moment to send the studio's state. */
  onChannelOpen?: () => void;
  /** `ice_connected` / `ice_disconnected` and `rejoin`, for the attendance events. */
  onEvent?: (event: PeerEvent) => void;
  /** The other side's audio-only switch changed. */
  onRemoteAudioOnly?: (on: boolean) => void;
  /** The remote stream changed (a new connection); attach it to the video element. */
  onRemoteStream?: (stream: MediaStream) => void;
  onError?: (error: unknown) => void;
}

export interface LessonPeerOptions {
  role: LessonSide;
  iceServers: RTCIceServer[];
  sendSignal: (type: SignalType, payload: string) => Promise<void>;
  handlers?: PeerHandlers;
  /** For tests. */
  createConnection?: (config: RTCConfiguration) => RTCPeerConnection;
  newSessionId?: () => string;
}

interface Envelope {
  /** Sender's session. */
  s: string;
  /** The session the sender is answering or talking to, when it knows. */
  t: string | null;
  d: unknown;
}

function randomId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}

export class LessonPeer {
  readonly role: LessonSide;
  readonly polite: boolean;
  private readonly iceServers: RTCIceServer[];
  private readonly sendSignal: LessonPeerOptions['sendSignal'];
  private readonly handlers: PeerHandlers;
  private readonly createConnection: (config: RTCConfiguration) => RTCPeerConnection;
  private readonly newSessionId: () => string;

  private connection: RTCPeerConnection | null = null;
  private channel: RTCDataChannel | null = null;
  private videoSender: RTCRtpSender | null = null;
  private audioSender: RTCRtpSender | null = null;
  private stream: MediaStream | null = null;
  sessionId = '';
  private remoteSession: string | null = null;
  private link: LinkState = 'idle';
  private makingOffer = false;
  private ignoreOffer = false;
  private settingRemoteAnswer = false;
  private seen = new Set<string>();
  private queue: Promise<void> = Promise.resolve();
  private outbox: Promise<void> = Promise.resolve();
  private restartTimer: ReturnType<typeof setTimeout> | null = null;
  private failTimer: ReturnType<typeof setTimeout> | null = null;
  private localTracks: { video: MediaStreamTrack | null; audio: MediaStreamTrack | null } = {
    video: null,
    audio: null,
  };
  private localAudioOnly = false;
  private remoteAudioOnly = false;
  private started = false;
  private closed = false;
  /** A remote description is applied: only a fresh connection can take another remote session. */
  private hasRemote = false;

  constructor(options: LessonPeerOptions) {
    this.role = options.role;
    this.polite = options.role === 'student';
    this.iceServers = options.iceServers;
    this.sendSignal = options.sendSignal;
    this.handlers = options.handlers ?? {};
    this.createConnection = options.createConnection ?? ((config) => new RTCPeerConnection(config));
    this.newSessionId = options.newSessionId ?? randomId;
  }

  get linkState(): LinkState {
    return this.link;
  }

  get remoteStream(): MediaStream | null {
    return this.stream;
  }

  get audioOnly(): boolean {
    return this.localAudioOnly || this.remoteAudioOnly;
  }

  /** Opens the connection. The student also tells the teacher it is here. */
  start(): void {
    if (this.started || this.closed) return;
    this.started = true;
    this.open();
  }

  private open(): void {
    this.sessionId = this.newSessionId();
    const connection = this.createConnection({ iceServers: this.iceServers });
    this.connection = connection;
    this.stream = typeof MediaStream === 'undefined' ? null : new MediaStream();
    if (this.stream) this.handlers.onRemoteStream?.(this.stream);
    this.makingOffer = false;
    this.ignoreOffer = false;
    this.settingRemoteAnswer = false;
    this.hasRemote = false;

    // Fixed transceivers: always one video and one audio, both ways. The offering side creates
    // them. The answering side takes the ones in the offer: a browser does not reuse transceivers
    // added with `addTransceiver` for an incoming offer, so it adopts the offer's instead.
    this.videoSender = null;
    this.audioSender = null;
    if (!this.polite) {
      this.videoSender = connection.addTransceiver('video', { direction: 'sendrecv' }).sender;
      this.audioSender = connection.addTransceiver('audio', { direction: 'sendrecv' }).sender;
      void this.attachTracks();
    }

    // Negotiated channel with a fixed id: both sides create it, so there is no glare over who does.
    this.channel = connection.createDataChannel(DATA_CHANNEL_LABEL, {
      negotiated: true,
      id: 0,
      ordered: true,
    });
    this.channel.onmessage = (event) => {
      const message = parseDataChannelMessage(event.data);
      if (message) this.receive(message);
    };
    this.channel.onopen = () => this.handlers.onChannelOpen?.();

    connection.onicecandidate = (event) => {
      if (!event.candidate) return;
      this.post('candidate', {
        s: this.sessionId,
        t: this.remoteSession,
        d: event.candidate.toJSON(),
      });
    };
    connection.ontrack = (event) => {
      this.stream?.addTrack(event.track);
    };
    connection.oniceconnectionstatechange = () => this.onIceState(connection);
    connection.onnegotiationneeded = () => {
      if (this.polite) return; // the student answers; it never has to offer
      void this.offer(connection);
    };
    this.setLink('connecting');
    if (this.polite) this.post('ready', { s: this.sessionId, t: this.remoteSession, d: null });
  }

  private async offer(connection: RTCPeerConnection, iceRestart = false): Promise<void> {
    if (connection !== this.connection || this.closed) return;
    try {
      this.makingOffer = true;
      if (iceRestart) connection.restartIce();
      await connection.setLocalDescription();
      if (connection !== this.connection) return;
      this.post('offer', {
        s: this.sessionId,
        t: this.remoteSession,
        d: connection.localDescription?.toJSON(),
      });
    } catch (error) {
      this.handlers.onError?.(error);
    } finally {
      this.makingOffer = false;
    }
  }

  private post(type: SignalType, envelope: Envelope): void {
    const payload = JSON.stringify(envelope);
    this.outbox = this.outbox
      .then(() => this.sendSignal(type, payload))
      .catch((error: unknown) => this.handlers.onError?.(error));
  }

  /** Signals sent to me; call with every new batch. Already handled ids are skipped. */
  handleSignals(signals: readonly IncomingSignal[]): void {
    // Before `start()` nothing is marked as handled, so the same list can be passed again later.
    if (!this.started || this.closed) return;
    for (const signal of signals) {
      if (this.seen.has(signal.id)) continue;
      this.seen.add(signal.id);
      this.queue = this.queue
        .then(() => this.handleSignal(signal))
        .catch((error: unknown) => this.handlers.onError?.(error));
    }
  }

  private async handleSignal(signal: IncomingSignal): Promise<void> {
    if (this.closed || !this.started) return;
    let envelope: Envelope;
    try {
      envelope = JSON.parse(signal.payload) as Envelope;
    } catch {
      return;
    }
    if (typeof envelope.s !== 'string') return;
    // Addressed to a session of mine that no longer exists.
    if (envelope.t && envelope.t !== this.sessionId) return;

    if (signal.type === 'ready') {
      // The student arrived or reloaded. A teacher with an unanswered offer keeps it: the student
      // will find it. A teacher already talking to another student session starts over.
      if (this.remoteSession !== envelope.s) {
        const negotiated = this.hasRemote;
        this.remoteSession = envelope.s;
        if (negotiated) await this.reset();
      }
      return;
    }
    // A bye changes nothing here: the next offer or ready of a new session replaces the connection.
    if (signal.type === 'bye') return;

    if (this.remoteSession === null) {
      if (signal.type === 'offer' || signal.type === 'answer') this.remoteSession = envelope.s;
      else return;
    } else if (envelope.s !== this.remoteSession) {
      if (signal.type === 'offer') {
        this.remoteSession = envelope.s;
        if (this.hasRemote) await this.reset();
      } else if (signal.type === 'answer' && envelope.t === this.sessionId) {
        this.remoteSession = envelope.s;
      } else {
        return; // a candidate or answer of a session that is gone
      }
    }

    const connection = this.connection;
    if (!connection) return;
    if (signal.type === 'candidate') {
      try {
        await connection.addIceCandidate(envelope.d as RTCIceCandidateInit);
      } catch (error) {
        if (!this.ignoreOffer) this.handlers.onError?.(error);
      }
      return;
    }
    // offer or answer
    const description = envelope.d as RTCSessionDescriptionInit;
    const readyForOffer =
      !this.makingOffer && (connection.signalingState === 'stable' || this.settingRemoteAnswer);
    const collision = description.type === 'offer' && !readyForOffer;
    this.ignoreOffer = !this.polite && collision;
    if (this.ignoreOffer) return;
    this.settingRemoteAnswer = description.type === 'answer';
    await connection.setRemoteDescription(description);
    this.hasRemote = true;
    this.settingRemoteAnswer = false;
    if (description.type === 'offer') {
      this.adoptTransceivers(connection);
      await connection.setLocalDescription();
      this.post('answer', {
        s: this.sessionId,
        t: envelope.s,
        d: connection.localDescription?.toJSON(),
      });
    }
  }

  /** The answering side sends on the offer's transceivers, so the answer says sendrecv. */
  private adoptTransceivers(connection: RTCPeerConnection): void {
    for (const transceiver of connection.getTransceivers()) {
      const kind = transceiver.receiver.track.kind;
      transceiver.direction = 'sendrecv';
      if (kind === 'video') this.videoSender = transceiver.sender;
      else if (kind === 'audio') this.audioSender = transceiver.sender;
    }
    void this.attachTracks();
  }

  // --- Connection state ---

  private onIceState(connection: RTCPeerConnection): void {
    if (connection !== this.connection || this.closed) return;
    const state = connection.iceConnectionState;
    if (state === 'connected' || state === 'completed') {
      this.clearTimers();
      const was = this.link;
      this.setLink('connected');
      if (was !== 'connected') this.handlers.onEvent?.('ice_connected');
    } else if (state === 'disconnected' || state === 'failed') {
      const was = this.link;
      if (was === 'connected') this.handlers.onEvent?.('ice_disconnected');
      if (this.link !== 'failed') this.setLink('reconnecting');
      if (!this.polite) {
        // The impolite side restarts ICE: at once when it has failed, after 5 s when disconnected.
        if (this.restartTimer) clearTimeout(this.restartTimer);
        this.restartTimer = setTimeout(
          () => void this.offer(connection, true),
          state === 'failed' ? 0 : ICE_RESTART_AFTER_MS,
        );
      }
      this.failTimer ??= setTimeout(() => {
        this.failTimer = null;
        if (this.link === 'reconnecting') this.setLink('failed');
      }, REJOIN_AFTER_MS);
    } else if (state === 'closed') {
      this.setLink('closed');
    }
  }

  private clearTimers(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer);
    if (this.failTimer) clearTimeout(this.failTimer);
    this.restartTimer = null;
    this.failTimer = null;
  }

  private setLink(state: LinkState): void {
    if (this.link === state) return;
    this.link = state;
    this.handlers.onLinkState?.(state);
  }

  // --- Tracks ---

  /** Attaches camera and microphone (or the program feed) with `replaceTrack`; null detaches. */
  async setLocalTracks(tracks: {
    video?: MediaStreamTrack | null;
    audio?: MediaStreamTrack | null;
  }): Promise<void> {
    if (tracks.video !== undefined) this.localTracks.video = tracks.video;
    if (tracks.audio !== undefined) this.localTracks.audio = tracks.audio;
    await this.attachTracks();
  }

  private async attachTracks(): Promise<void> {
    try {
      await this.videoSender?.replaceTrack(this.audioOnly ? null : this.localTracks.video);
      await this.audioSender?.replaceTrack(this.localTracks.audio);
    } catch (error) {
      this.handlers.onError?.(error);
    }
  }

  get videoSenderForTier(): RTCRtpSender | null {
    return this.videoSender;
  }

  async getStats(): Promise<RTCStatsReport> {
    if (!this.connection) throw new Error('not connected');
    return await this.connection.getStats();
  }

  // --- Data channel ---

  send(message: DistributiveOmit<DataChannelMessage, 'v'>): boolean {
    const channel = this.channel;
    if (!channel || channel.readyState !== 'open') return false;
    channel.send(
      encodeDataChannelMessage({ ...message, v: DATA_CHANNEL_VERSION } as DataChannelMessage),
    );
    return true;
  }

  private receive(message: DataChannelMessage): void {
    if (message.type === 'quality') {
      this.remoteAudioOnly = message.mode === 'audio_only';
      void this.attachTracks();
      this.handlers.onRemoteAudioOnly?.(this.remoteAudioOnly);
    } else if (message.type === 'ping' && !message.reply) {
      this.send({ type: 'ping', at: message.at, reply: true });
    }
    this.handlers.onMessage?.(message);
  }

  /** Stops video both ways and keeps audio, slides and the data channel (decision G2). */
  setAudioOnly(on: boolean): void {
    if (this.localAudioOnly === on) return;
    this.localAudioOnly = on;
    void this.attachTracks();
    this.send({ type: 'quality', mode: on ? 'audio_only' : 'full' });
  }

  // --- Rejoin and close ---

  private async reset(): Promise<void> {
    this.clearTimers();
    this.teardown();
    this.open();
  }

  /** Throws the connection away and builds a new one; the other side follows (new session). */
  async rejoin(): Promise<void> {
    if (this.closed) return;
    this.post('bye', { s: this.sessionId, t: this.remoteSession, d: null });
    this.remoteSession = null;
    this.handlers.onEvent?.('rejoin');
    await this.reset();
  }

  private teardown(): void {
    const connection = this.connection;
    this.connection = null;
    if (this.channel) this.channel.onmessage = null;
    this.channel = null;
    if (connection) {
      connection.onicecandidate = null;
      connection.ontrack = null;
      connection.oniceconnectionstatechange = null;
      connection.onnegotiationneeded = null;
      connection.close();
    }
  }

  close(): void {
    if (this.closed) return;
    if (this.started) this.post('bye', { s: this.sessionId, t: this.remoteSession, d: null });
    this.closed = true;
    this.clearTimers();
    this.teardown();
    this.setLink('closed');
  }
}
