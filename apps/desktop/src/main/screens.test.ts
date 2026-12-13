import { describe, expect, it, vi } from 'vitest';
import { ScreenPicker, type CapturerSource } from './screens';

const image = (empty = false, url = 'data:image/png;base64,AA') => ({
  toDataURL: () => url,
  isEmpty: () => empty,
});
const source = (id: string, name: string, extra: Partial<CapturerSource> = {}): CapturerSource => ({
  id,
  name,
  thumbnail: image(),
  appIcon: null,
  ...extra,
});

const sources = [
  source('screen:0:0', 'Screen 1'),
  source('window:12:0', 'Slides.pptx - PowerPoint', {
    appIcon: image(false, 'data:image/png;base64,BB'),
  }),
  source('window:99:0', 'Hidden', { thumbnail: image(true) }),
];

function picker() {
  const capturer = { getSources: vi.fn(async () => sources) };
  return { picker: new ScreenPicker(capturer), capturer };
}

describe('ScreenPicker.list', () => {
  it('lists screens and windows with thumbnails and icons, without the ones that have no picture', async () => {
    const { picker: p, capturer } = picker();
    const list = await p.list();
    expect(list.map((s) => [s.id, s.kind])).toEqual([
      ['screen:0:0', 'screen'],
      ['window:12:0', 'window'],
    ]);
    expect(list[1]?.appIcon).toBe('data:image/png;base64,BB');
    expect(list[0]).not.toHaveProperty('appIcon');
    expect(capturer.getSources).toHaveBeenCalledWith(
      expect.objectContaining({ types: ['screen', 'window'], fetchWindowIcons: true }),
    );
  });
});

describe('ScreenPicker.handleRequest', () => {
  const getSource = async (id: string) => sources.find((s) => s.id === id);

  it('denies a request when nothing was chosen', async () => {
    const { picker: p } = picker();
    const callback = vi.fn();
    await p.handleRequest(callback, getSource);
    expect(callback).toHaveBeenCalledWith({});
  });

  it('gives the chosen source once, with the computer sound when asked', async () => {
    const { picker: p } = picker();
    p.choose({ id: 'window:12:0', systemAudio: true });
    const first = vi.fn();
    await p.handleRequest(first, getSource);
    expect(first).toHaveBeenCalledWith({ video: sources[1], audio: 'loopback' });
    const second = vi.fn();
    await p.handleRequest(second, getSource);
    expect(second).toHaveBeenCalledWith({});
  });

  it('shares without sound by default, and denies when the window is gone', async () => {
    const { picker: p } = picker();
    p.choose({ id: 'screen:0:0', systemAudio: false });
    const silent = vi.fn();
    await p.handleRequest(silent, getSource);
    expect(silent).toHaveBeenCalledWith({ video: sources[0] });

    p.choose({ id: 'window:404:0', systemAudio: false });
    const gone = vi.fn();
    await p.handleRequest(gone, getSource);
    expect(gone).toHaveBeenCalledWith({});
  });

  it('clearing the choice denies the next request', async () => {
    const { picker: p } = picker();
    p.choose({ id: 'screen:0:0', systemAudio: false });
    p.choose(null);
    const callback = vi.fn();
    await p.handleRequest(callback, getSource);
    expect(callback).toHaveBeenCalledWith({});
  });
});
