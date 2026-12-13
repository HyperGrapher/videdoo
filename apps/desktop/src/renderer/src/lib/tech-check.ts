/**
 * The measurements of the tech check (plan/06), each as a small function with its browser parts
 * passed in, so they can be tested without a camera or a network.
 */

export interface DeviceResult {
  cameraOk: boolean;
  microphoneOk: boolean;
}

type MediaLike = Pick<MediaDevices, 'getUserMedia'>;

async function opens(media: MediaLike, constraints: MediaStreamConstraints): Promise<boolean> {
  try {
    const stream = await media.getUserMedia(constraints);
    for (const track of stream.getTracks()) track.stop();
    return true;
  } catch {
    return false;
  }
}

/** Opens the camera and the microphone one after the other and closes them again. */
export async function checkDevices(media: MediaLike): Promise<DeviceResult> {
  const cameraOk = await opens(media, { video: true });
  const microphoneOk = await opens(media, { audio: true });
  return { cameraOk, microphoneOk };
}

/** The middle value of the successful timings, or null when none succeeded. */
export function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid]! : (sorted[mid - 1]! + sorted[mid]!) / 2;
}

/** Times `ping` (one round trip to the server) `rounds` times; failures are skipped. */
export async function measureRtt(
  ping: () => Promise<unknown>,
  now: () => number,
  rounds = 5,
): Promise<number | null> {
  const timings: number[] = [];
  for (let i = 0; i < rounds; i += 1) {
    const started = now();
    try {
      await ping();
      timings.push(now() - started);
    } catch {
      // A failed round does not count.
    }
  }
  return median(timings);
}

export interface RelayPeer {
  onicecandidate: ((event: { candidate: { candidate: string } | null }) => void) | null;
  createDataChannel(label: string): unknown;
  createOffer(): Promise<{ type: 'offer'; sdp?: string }>;
  setLocalDescription(description: { type: 'offer'; sdp?: string }): Promise<void>;
  close(): void;
}

/**
 * True when the TURN servers hand out a relay candidate: the browser is forced to use only relays
 * (`iceTransportPolicy: 'relay'`), so a `typ relay` candidate proves the firewall lets relayed
 * traffic through. False after `timeoutMs` without one.
 */
export function relayAvailable(
  createPeer: (config: { iceServers: unknown[]; iceTransportPolicy: 'relay' }) => RelayPeer,
  iceServers: unknown[],
  timeoutMs = 8000,
): Promise<boolean> {
  if (!iceServers.some((server) => (server as { username?: unknown }).username !== undefined)) {
    // No TURN credentials (not configured): nothing to test.
    return Promise.resolve(false);
  }
  return new Promise<boolean>((resolve) => {
    const peer = createPeer({ iceServers, iceTransportPolicy: 'relay' });
    const finish = (result: boolean) => {
      clearTimeout(timer);
      peer.onicecandidate = null;
      peer.close();
      resolve(result);
    };
    const timer = setTimeout(() => finish(false), timeoutMs);
    peer.onicecandidate = (event) => {
      if (event.candidate?.candidate.includes(' typ relay')) finish(true);
    };
    peer.createDataChannel('check');
    peer
      .createOffer()
      .then((offer) => peer.setLocalDescription(offer))
      .catch(() => finish(false));
  });
}
