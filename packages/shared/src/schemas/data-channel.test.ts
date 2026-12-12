import { describe, expect, it } from 'vitest';
import { encodeDataChannelMessage, parseDataChannelMessage } from './data-channel';

describe('data channel messages', () => {
  it('round-trips a chat message', () => {
    const raw = encodeDataChannelMessage({ v: 1, type: 'chat', id: 'a1', text: 'Hello', at: 5 });
    expect(parseDataChannelMessage(raw)).toEqual({
      v: 1,
      type: 'chat',
      id: 'a1',
      text: 'Hello',
      at: 5,
    });
  });

  it('round-trips quality, state and ping', () => {
    for (const message of [
      { v: 1, type: 'quality', mode: 'audio_only' },
      {
        v: 1,
        type: 'state',
        layout: 'face',
        screenShare: false,
        recording: true,
        studentPen: false,
      },
      { v: 1, type: 'ping', at: 10, reply: true },
    ] as const) {
      expect(parseDataChannelMessage(JSON.stringify(message))).toEqual(message);
    }
  });

  it('drops malformed, unknown, wrong-version and oversized input', () => {
    expect(parseDataChannelMessage('not json')).toBeNull();
    expect(parseDataChannelMessage(JSON.stringify({ v: 1, type: 'nope' }))).toBeNull();
    expect(parseDataChannelMessage(JSON.stringify({ v: 2, type: 'ping', at: 1 }))).toBeNull();
    expect(
      parseDataChannelMessage(JSON.stringify({ v: 1, type: 'chat', id: 'x', text: '', at: 1 })),
    ).toBeNull();
    expect(parseDataChannelMessage(new ArrayBuffer(4))).toBeNull();
    expect(parseDataChannelMessage('x'.repeat(70_000))).toBeNull();
  });
});
