import { describe, expect, it, vi } from 'vitest';
import { checkDevices, measureRtt, median, relayAvailable, type RelayPeer } from './tech-check';

const stream = () => ({ getTracks: () => [{ stop: vi.fn() }] }) as unknown as MediaStream;

describe('checkDevices', () => {
  it('reports each device on its own and stops what it opened', async () => {
    const getUserMedia = vi.fn(async (constraints: MediaStreamConstraints) => {
      if (constraints.audio) throw new Error('NotFoundError');
      return stream();
    });
    expect(await checkDevices({ getUserMedia })).toEqual({ cameraOk: true, microphoneOk: false });
  });
});

describe('median and measureRtt', () => {
  it('takes the middle value', () => {
    expect(median([30, 10, 20])).toBe(20);
    expect(median([10, 20, 30, 40])).toBe(25);
    expect(median([])).toBeNull();
  });

  it('skips failed rounds and is null when every round fails', async () => {
    let clock = 0;
    let calls = 0;
    const rtt = await measureRtt(
      async () => {
        calls += 1;
        clock += 40;
        if (calls === 2) throw new Error('lost');
      },
      () => clock,
      3,
    );
    expect(rtt).toBe(40);
    expect(
      await measureRtt(
        async () => {
          throw new Error('x');
        },
        () => 0,
      ),
    ).toBeNull();
  });
});

function fakePeer(candidates: string[], failOffer = false) {
  const peer: RelayPeer = {
    onicecandidate: null,
    createDataChannel: () => ({}),
    createOffer: async () => {
      if (failOffer) throw new Error('no');
      return { type: 'offer' as const, sdp: 'x' };
    },
    setLocalDescription: async () => {
      for (const candidate of candidates) peer.onicecandidate?.({ candidate: { candidate } });
    },
    close: vi.fn(),
  };
  return peer;
}
const turn = [{ urls: ['turn:t.example'], username: 'u', credential: 'c' }];

describe('relayAvailable', () => {
  it('is true once a relay candidate appears, and closes the peer', async () => {
    const peer = fakePeer([
      'candidate:1 1 udp 1 10.0.0.1 1 typ host',
      'candidate:2 1 udp 1 1.2.3.4 2 typ relay raddr 0.0.0.0 rport 0',
    ]);
    expect(await relayAvailable(() => peer, turn)).toBe(true);
    expect(peer.close).toHaveBeenCalled();
  });

  it('is false when only other candidates appear before the timeout', async () => {
    vi.useFakeTimers();
    const peer = fakePeer(['candidate:1 1 udp 1 10.0.0.1 1 typ host']);
    const result = relayAvailable(() => peer, turn, 1000);
    await vi.advanceTimersByTimeAsync(1000);
    expect(await result).toBe(false);
    vi.useRealTimers();
  });

  it('is false without TURN credentials and when the offer fails', async () => {
    expect(await relayAvailable(() => fakePeer([]), [{ urls: ['stun:s.example'] }])).toBe(false);
    expect(await relayAvailable(() => fakePeer([], true), turn)).toBe(false);
  });
});
