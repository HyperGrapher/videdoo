import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DataChannelMessage, StrokePoint } from '@videdoo/shared';
import { StrokeInput } from './stroke-input';

const ink = { tool: 'pen', color: '#dc2626', width: 0.004 } as const;
const p = (x: number): StrokePoint => [x, 0.5, 0.5, 0];

beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());

function setup(author: 'teacher' | 'student' = 'teacher') {
  const sent: DataChannelMessage[] = [];
  let n = 0;
  const input = new StrokeInput(
    author,
    (m) => sent.push(m),
    () => `id${++n}`,
    40,
  );
  return { input, sent };
}

describe('StrokeInput', () => {
  it('begins with the first point and ends with the rest flushed first', () => {
    const { input, sent } = setup();
    input.begin(ink, p(0.1));
    input.move(p(0.2));
    input.move(p(0.3));
    input.end();
    expect(sent.map((m) => m.type)).toEqual(['stroke.begin', 'stroke.points', 'stroke.end']);
    expect(sent[1]).toMatchObject({ id: 'id1', points: [p(0.2), p(0.3)] });
    expect(sent[0]).toMatchObject({ author: 'teacher', tool: 'pen', color: '#dc2626' });
  });

  it('batches points and sends them after the flush delay', () => {
    const { input, sent } = setup();
    input.begin(ink, p(0.1));
    input.move(p(0.2));
    expect(sent).toHaveLength(1);
    vi.advanceTimersByTime(40);
    expect(sent.map((m) => m.type)).toEqual(['stroke.begin', 'stroke.points']);
  });

  it('never sends more than 200 points in one message', () => {
    const { input, sent } = setup();
    input.begin(ink, p(0));
    for (let i = 0; i < 450; i += 1) input.move(p(i / 450));
    input.end();
    const batches = sent.filter((m) => m.type === 'stroke.points');
    expect(batches.every((m) => m.type === 'stroke.points' && m.points.length <= 200)).toBe(true);
    expect(
      batches.reduce((sum, m) => sum + (m.type === 'stroke.points' ? m.points.length : 0), 0),
    ).toBe(450);
  });

  it('names the page for a student stroke and gives each stroke its own id', () => {
    const { input, sent } = setup('student');
    input.begin(ink, p(0.1), 4);
    input.end();
    input.begin(ink, p(0.2), 4);
    input.end();
    const begins = sent.filter((m) => m.type === 'stroke.begin');
    expect(begins.map((m) => m.type === 'stroke.begin' && m.page)).toEqual([4, 4]);
    expect(begins.map((m) => m.type === 'stroke.begin' && m.id)).toEqual(['id1', 'id2']);
  });

  it('ignores moves and ends without a stroke', () => {
    const { input, sent } = setup();
    input.move(p(0.1));
    input.end();
    expect(sent).toHaveLength(0);
    expect(input.activeId).toBeNull();
  });
});
