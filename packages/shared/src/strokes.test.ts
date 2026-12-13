import { describe, expect, it } from 'vitest';
import { dataChannelMessageSchema, type DataChannelMessage } from './schemas/data-channel';
import {
  acceptStudentMessage,
  snapshotMessages,
  PointRateLimiter,
  StudentStrokeIds,
  StrokeBoard,
  type PenGate,
  type StrokeAuthor,
  type StrokePoint,
} from './strokes';

const V = 1 as const;
const p = (x: number, y = 0.5): StrokePoint => [x, y, 0.5, 0];

function begin(
  id: string,
  author: StrokeAuthor,
  points: StrokePoint[],
  extra: { tool?: 'pen' | 'highlighter' | 'eraser'; page?: number; width?: number } = {},
): DataChannelMessage {
  return {
    v: V,
    type: 'stroke.begin',
    id,
    author,
    tool: extra.tool ?? 'pen',
    color: author === 'student' ? '#2563eb' : '#dc2626',
    width: extra.width ?? 0.004,
    page: extra.page,
    points,
  };
}
const end = (id: string): DataChannelMessage => ({ v: V, type: 'stroke.end', id });

function draw(
  board: StrokeBoard,
  id: string,
  author: StrokeAuthor,
  points: StrokePoint[],
  page?: number,
) {
  board.apply(begin(id, author, points.slice(0, 1), { page }));
  board.apply({ v: V, type: 'stroke.points', id, points: points.slice(1) });
  board.apply(end(id));
}

describe('StrokeBoard', () => {
  it('builds a stroke from begin, points and end', () => {
    const board = new StrokeBoard();
    board.openDeck('deck', 1);
    draw(board, 'a', 'teacher', [p(0.1, 0.1), p(0.2, 0.2), p(0.3, 0.3)]);
    expect(board.strokes()).toHaveLength(1);
    expect(board.strokes()[0]).toMatchObject({ id: 'a', author: 'teacher', done: true });
    expect(board.strokes()[0]!.points).toHaveLength(3);
  });

  it('keeps ink per page and per deck', () => {
    const board = new StrokeBoard();
    board.openDeck('deck', 1);
    draw(board, 'a', 'teacher', [p(0.1, 0.1), p(0.2, 0.2)]);
    board.setPage(2);
    expect(board.strokes()).toHaveLength(0);
    draw(board, 'b', 'teacher', [p(0.5, 0.5), p(0.6, 0.6)]);
    board.setPage(1);
    expect(board.strokes().map((s) => s.id)).toEqual(['a']);
    // The same deck on another page keeps the ink; a new deck starts clean.
    board.openDeck('deck', 2);
    expect(board.strokes().map((s) => s.id)).toEqual(['b']);
    board.openDeck('other', 1);
    expect(board.strokes(1)).toHaveLength(0);
    expect(board.strokes(2)).toHaveLength(0);
  });

  it('draws a student stroke on the page it names, even after the page changed', () => {
    const board = new StrokeBoard();
    board.openDeck('deck', 3);
    draw(board, 's', 'student', [p(0.2, 0.2), p(0.3, 0.3)], 2);
    expect(board.strokes(2).map((s) => s.id)).toEqual(['s']);
    expect(board.strokes(3)).toHaveLength(0);
  });

  it('ignores points for a stroke that never began', () => {
    const board = new StrokeBoard();
    board.openDeck('deck', 1);
    expect(board.apply({ v: V, type: 'stroke.points', id: 'ghost', points: [p(0, 0)] })).toBe(
      false,
    );
    expect(board.apply(end('ghost'))).toBe(false);
  });

  describe('clear', () => {
    function twoAuthors() {
      const board = new StrokeBoard();
      board.openDeck('deck', 1);
      draw(board, 't', 'teacher', [p(0.1, 0.1), p(0.2, 0.1)]);
      draw(board, 's', 'student', [p(0.1, 0.5), p(0.2, 0.5)], 1);
      return board;
    }

    it('"all" removes the ink of both authors on that page', () => {
      const board = twoAuthors();
      board.apply({ v: V, type: 'stroke.clear', page: 1, scope: 'all' });
      expect(board.strokes()).toHaveLength(0);
    });

    it('"student" removes only the student ink', () => {
      const board = twoAuthors();
      board.apply({ v: V, type: 'stroke.clear', page: 1, scope: 'student' });
      expect(board.strokes().map((s) => s.id)).toEqual(['t']);
    });

    it('only clears the named page', () => {
      const board = twoAuthors();
      board.setPage(2);
      draw(board, 'u', 'teacher', [p(0.3, 0.3), p(0.4, 0.3)]);
      board.apply({ v: V, type: 'stroke.clear', page: 1, scope: 'all' });
      expect(board.strokes(2).map((s) => s.id)).toEqual(['u']);
    });
  });

  describe('undo', () => {
    it('removes the author’s own stroke', () => {
      const board = new StrokeBoard();
      board.openDeck('deck', 1);
      draw(board, 't', 'teacher', [p(0.1, 0.1), p(0.2, 0.1)]);
      expect(board.apply({ v: V, type: 'stroke.undo', author: 'teacher', id: 't' })).toBe(true);
      expect(board.strokes()).toHaveLength(0);
    });

    it('does not remove another author’s stroke', () => {
      const board = new StrokeBoard();
      board.openDeck('deck', 1);
      draw(board, 't', 'teacher', [p(0.1, 0.1), p(0.2, 0.1)]);
      expect(board.apply({ v: V, type: 'stroke.undo', author: 'student', id: 't' })).toBe(false);
      expect(board.strokes()).toHaveLength(1);
    });
  });

  describe('eraser', () => {
    it('removes the author’s strokes it touches, and no others', () => {
      const board = new StrokeBoard();
      board.openDeck('deck', 1);
      draw(board, 'near', 'teacher', [p(0.1, 0.1), p(0.3, 0.1)]);
      draw(board, 'far', 'teacher', [p(0.1, 0.8), p(0.3, 0.8)]);
      draw(board, 'mine', 'student', [p(0.1, 0.1), p(0.3, 0.1)], 1);
      board.apply(begin('e', 'teacher', [p(0.2, 0.1)], { tool: 'eraser', width: 0.03 }));
      board.apply(end('e'));
      expect(
        board
          .strokes()
          .map((s) => s.id)
          .sort(),
      ).toEqual(['far', 'mine']);
    });

    it('does not draw the eraser itself', () => {
      const board = new StrokeBoard();
      board.openDeck('deck', 1);
      board.apply(begin('e', 'student', [p(0.5, 0.5)], { tool: 'eraser', page: 1 }));
      board.apply(end('e'));
      expect(board.strokes()).toHaveLength(0);
    });
  });
});

describe('acceptStudentMessage', () => {
  const gate: PenGate = { allowed: true, drawingSurface: true, page: 2 };
  const studentBegin = begin('s', 'student', [p(0.1, 0.1)], { page: 2 });
  const accept = (
    message: DataChannelMessage,
    g: PenGate = gate,
    now = 1000,
    ids = new StudentStrokeIds(),
  ) => acceptStudentMessage(message, g, new PointRateLimiter(), now, ids);

  it('keeps a stroke on the current page while the pen is allowed', () => {
    expect(accept(studentBegin)).toBe(true);
  });

  it('drops strokes while the switch is off', () => {
    expect(accept(studentBegin, { ...gate, allowed: false })).toBe(false);
    expect(
      accept(
        { v: V, type: 'stroke.points', id: 's', points: [p(0, 0)] },
        { ...gate, allowed: false },
      ),
    ).toBe(false);
  });

  it('drops strokes when the main source is not a slide, board or image', () => {
    expect(accept(studentBegin, { ...gate, drawingSurface: false })).toBe(false);
  });

  it('drops a stroke for another page, or one that names none', () => {
    expect(accept(begin('s', 'student', [p(0, 0)], { page: 3 }))).toBe(false);
    expect(accept(begin('s', 'student', [p(0, 0)]))).toBe(false);
  });

  it('drops a stroke that claims to be the teacher’s', () => {
    expect(accept(begin('s', 'teacher', [p(0, 0)], { page: 2 }))).toBe(false);
  });

  it('never accepts a clear or a slide change from the student', () => {
    expect(accept({ v: V, type: 'stroke.clear', page: 2, scope: 'all' })).toBe(false);
    expect(accept({ v: V, type: 'slide.page', page: 5 })).toBe(false);
  });

  it('lets the student undo only their own ink', () => {
    expect(accept({ v: V, type: 'stroke.undo', author: 'student', id: 's' })).toBe(true);
    expect(accept({ v: V, type: 'stroke.undo', author: 'teacher', id: 't' })).toBe(false);
  });

  it('drops points beyond the rate limit and recovers the next second', () => {
    const limiter = new PointRateLimiter(10);
    const burst = (n: number): DataChannelMessage => ({
      v: V,
      type: 'stroke.points',
      id: 's',
      points: Array.from({ length: n }, () => p(0.1, 0.1)),
    });
    const ids = new StudentStrokeIds();
    ids.begin('s');
    expect(acceptStudentMessage(burst(8), gate, limiter, 5000, ids)).toBe(true);
    expect(acceptStudentMessage(burst(8), gate, limiter, 5200, ids)).toBe(false);
    expect(acceptStudentMessage(burst(8), gate, limiter, 6300, ids)).toBe(true);
  });

  it('lets a stroke be continued and ended only by the student who began it', () => {
    const ids = new StudentStrokeIds();
    const points = (id: string): DataChannelMessage => ({
      v: V,
      type: 'stroke.points',
      id,
      points: [p(0.2, 0.2)],
    });
    const stop = (id: string): DataChannelMessage => ({ v: V, type: 'stroke.end', id });
    // Nothing was begun yet: the teacher's stroke 't' cannot be touched.
    expect(accept(points('t'), gate, 1000, ids)).toBe(false);
    expect(accept(stop('t'), gate, 1000, ids)).toBe(false);
    expect(accept(studentBegin, gate, 1000, ids)).toBe(true);
    expect(accept(points('s'), gate, 1000, ids)).toBe(true);
    expect(accept(stop('s'), gate, 1000, ids)).toBe(true);
    expect(accept(points('t'), gate, 1000, ids)).toBe(false);
  });

  it('refuses a begin with an id that is already used, by the student or the teacher', () => {
    const teacherIds = new Set(['teacher-stroke']);
    const ids = new StudentStrokeIds((id) => teacherIds.has(id));
    expect(accept(studentBegin, gate, 1000, ids)).toBe(true);
    expect(accept(studentBegin, gate, 1000, ids)).toBe(false);
    expect(
      accept(begin('teacher-stroke', 'student', [p(0, 0)], { page: 2 }), gate, 1000, ids),
    ).toBe(false);
  });

  it('keeps only the student colour and sane widths', () => {
    const colored = (color: string, width: number) =>
      ({
        ...begin('c', 'student', [p(0.1, 0.1)], { page: 2 }),
        color,
        width,
      }) as DataChannelMessage;
    expect(accept(colored('#dc2626', 0.003))).toBe(false);
    expect(accept(colored('#2563eb', 0.5))).toBe(false);
    expect(accept(colored('#2563eb', 0.007))).toBe(true);
  });
});

describe('snapshotMessages', () => {
  it('rebuilds the same ink on a fresh board, including long strokes and both authors', () => {
    const source = new StrokeBoard();
    source.openDeck('deck', 2);
    const long = Array.from({ length: 450 }, (_, i) => p(i / 450, 0.3));
    draw(source, 'long', 'teacher', long);
    draw(source, 'mine', 'student', [p(0.1, 0.8), p(0.2, 0.8)], 2);
    source.apply(begin('open', 'teacher', [p(0.5, 0.5)]));

    const messages = snapshotMessages(source.strokes(), 2);
    expect(messages.every((m) => m.type !== 'stroke.points' || m.points.length <= 200)).toBe(true);

    const copy = new StrokeBoard();
    copy.openDeck('deck', 2);
    for (const message of messages) copy.apply(message);
    expect(copy.strokes()).toEqual(source.strokes());
  });
});

describe('stroke.begin in the data channel schema', () => {
  const ok = begin('x', 'teacher', [p(0.1, 0.1)], { page: 1 });
  it('accepts the colours and widths the pens use', () => {
    expect(dataChannelMessageSchema.safeParse(ok).success).toBe(true);
    expect(dataChannelMessageSchema.safeParse({ ...ok, width: 0.045 }).success).toBe(true);
  });
  it('refuses a colour that is not #rrggbb and widths outside the range', () => {
    for (const color of ['red', 'url(x)', '#fff', '#12345g', 'rgba(0,0,0,1)']) {
      expect(dataChannelMessageSchema.safeParse({ ...ok, color }).success).toBe(false);
    }
    for (const width of [0, -1, 0.101, 5, Number.NaN]) {
      expect(dataChannelMessageSchema.safeParse({ ...ok, width }).success).toBe(false);
    }
  });
});
