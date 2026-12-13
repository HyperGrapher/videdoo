/**
 * The annotation protocol as pure state (plan/05, decision S1): the teacher draws on slides, board
 * pages and images; the student draws too while the teacher's "Let student draw" switch is on.
 * Both sides feed the same `stroke.*` messages into a `StrokeBoard`, so they end up with the same
 * ink. Points are normalised 0-1 to the slide: [x, y, pressure, t].
 */
import { STUDENT_INK_COLOR, MAX_INK_WIDTH } from './ink';
import { DATA_CHANNEL_VERSION, type DataChannelMessage } from './schemas/data-channel';

export type StrokeAuthor = 'teacher' | 'student';
export type StrokeTool = 'pen' | 'highlighter' | 'eraser';
export type StrokePoint = [x: number, y: number, pressure: number, t: number];

export interface Stroke {
  id: string;
  author: StrokeAuthor;
  tool: Exclude<StrokeTool, 'eraser'>;
  color: string;
  /** Fraction of the slide width. */
  width: number;
  points: StrokePoint[];
  /** False while the pointer is still down. */
  done: boolean;
}

interface Pending {
  id: string;
  author: StrokeAuthor;
  tool: StrokeTool;
  width: number;
  page: number;
  points: StrokePoint[];
}

/** An eraser removes the same author's strokes that it touches. */
export function strokeTouches(stroke: Stroke, eraser: StrokePoint[], radius: number): boolean {
  const reach = radius + stroke.width / 2;
  for (const [ex, ey] of eraser) {
    for (let i = 0; i < stroke.points.length; i += 1) {
      const [ax, ay] = stroke.points[i]!;
      const next = stroke.points[i + 1] ?? stroke.points[i]!;
      if (distanceToSegment(ex, ey, ax, ay, next[0], next[1]) <= reach) return true;
    }
  }
  return false;
}

function distanceToSegment(
  px: number,
  py: number,
  ax: number,
  ay: number,
  bx: number,
  by: number,
): number {
  const dx = bx - ax;
  const dy = by - ay;
  const lengthSquared = dx * dx + dy * dy;
  const t =
    lengthSquared === 0
      ? 0
      : Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / lengthSquared));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** The ink of one deck, page by page. */
export class StrokeBoard {
  private pages = new Map<number, Stroke[]>();
  private pending = new Map<string, Pending>();
  private page = 1;
  private deckId: string | null = null;

  get currentPage(): number {
    return this.page;
  }

  get currentDeck(): string | null {
    return this.deckId;
  }

  /** Whether a stroke with this id exists on any page, or is being drawn. */
  has(id: string): boolean {
    if (this.pending.has(id)) return true;
    for (const list of this.pages.values())
      if (list.some((stroke) => stroke.id === id)) return true;
    return false;
  }

  /** `slide.open` starts a new deck (empty), or reopens the same one on another page. */
  openDeck(deckId: string, page: number): void {
    if (deckId !== this.deckId) {
      this.pages.clear();
      this.pending.clear();
      this.deckId = deckId;
    }
    this.page = page;
  }

  setPage(page: number): void {
    this.page = page;
  }

  strokes(page = this.page): readonly Stroke[] {
    return this.pages.get(page) ?? [];
  }

  /** Applies one `stroke.*` message; returns true when the picture changed. */
  apply(message: DataChannelMessage): boolean {
    switch (message.type) {
      case 'stroke.begin': {
        // A stroke belongs to the page it was started on; a student message names its page.
        const page = message.page ?? this.page;
        this.pending.set(message.id, {
          id: message.id,
          author: message.author,
          tool: message.tool,
          width: message.width,
          page,
          points: [...message.points],
        });
        if (message.tool !== 'eraser') {
          this.list(page).push({
            id: message.id,
            author: message.author,
            tool: message.tool,
            color: message.color,
            width: message.width,
            points: [...message.points],
            done: false,
          });
        }
        return true;
      }
      case 'stroke.points': {
        const pending = this.pending.get(message.id);
        if (!pending) return false;
        pending.points.push(...message.points);
        const stroke = this.find(pending.page, message.id);
        stroke?.points.push(...message.points);
        return true;
      }
      case 'stroke.end': {
        const pending = this.pending.get(message.id);
        if (!pending) return false;
        this.pending.delete(message.id);
        const stroke = this.find(pending.page, message.id);
        if (stroke) stroke.done = true;
        if (pending.tool === 'eraser') this.erase(pending);
        return true;
      }
      case 'stroke.clear': {
        const list = this.pages.get(message.page);
        if (!list) return false;
        const kept = message.scope === 'all' ? [] : list.filter((s) => s.author !== 'student');
        const changed = kept.length !== list.length;
        this.pages.set(message.page, kept);
        return changed;
      }
      case 'stroke.undo': {
        // An author undoes only their own stroke.
        for (const list of this.pages.values()) {
          const index = list.findIndex((s) => s.id === message.id && s.author === message.author);
          if (index >= 0) {
            list.splice(index, 1);
            return true;
          }
        }
        return false;
      }
      default:
        return false;
    }
  }

  private erase(eraser: Pending): void {
    const list = this.pages.get(eraser.page);
    if (!list) return;
    const kept = list.filter(
      (s) => s.author !== eraser.author || !strokeTouches(s, eraser.points, eraser.width / 2),
    );
    this.pages.set(eraser.page, kept);
  }

  private list(page: number): Stroke[] {
    let list = this.pages.get(page);
    if (!list) {
      list = [];
      this.pages.set(page, list);
    }
    return list;
  }

  private find(page: number, id: string): Stroke | undefined {
    return this.pages.get(page)?.find((s) => s.id === id);
  }
}

/**
 * The messages that rebuild the ink of one page: sent to a student who joins late or rejoins.
 * Long strokes are split in batches of at most 200 points, the limit of the protocol.
 */
export function snapshotMessages(strokes: readonly Stroke[], page: number): DataChannelMessage[] {
  const out: DataChannelMessage[] = [];
  for (const stroke of strokes) {
    const [first, ...rest] = [stroke.points.slice(0, 200), stroke.points.slice(200)];
    out.push({
      v: DATA_CHANNEL_VERSION,
      type: 'stroke.begin',
      id: stroke.id,
      page,
      author: stroke.author,
      tool: stroke.tool,
      color: stroke.color,
      width: stroke.width,
      points: first!,
    });
    for (let i = 0; i < rest[0]!.length; i += 200) {
      out.push({
        v: DATA_CHANNEL_VERSION,
        type: 'stroke.points',
        id: stroke.id,
        points: rest[0]!.slice(i, i + 200),
      });
    }
    if (stroke.done) out.push({ v: DATA_CHANNEL_VERSION, type: 'stroke.end', id: stroke.id });
  }
  return out;
}

// --- The studio is the authority for student ink (decision S1) ---

export interface PenGate {
  /** The "Let student draw" switch. */
  allowed: boolean;
  /** The main source is a slide, board page or image (not screen share, face only or a camera). */
  drawingSurface: boolean;
  page: number;
}

/** Student points per second the studio accepts. */
export const STUDENT_POINTS_PER_SECOND = 400;

export class PointRateLimiter {
  private windowStart = 0;
  private count = 0;

  constructor(private readonly perSecond = STUDENT_POINTS_PER_SECOND) {}

  /** True while the points of the current second stay within the limit. */
  allow(points: number, now: number): boolean {
    if (now - this.windowStart >= 1000) {
      this.windowStart = now;
      this.count = 0;
    }
    this.count += points;
    return this.count <= this.perSecond;
  }
}

/** The most stroke ids one lesson's student can begin. */
const MAX_STUDENT_STROKES = 5000;

/**
 * The stroke ids the student has begun in this lesson, so that later `points` and `end` messages
 * can only continue those, never a stroke the teacher is drawing. `isUsed` says whether an id
 * already belongs to a stroke on the board (the teacher's, say): a student cannot begin with it.
 */
export class StudentStrokeIds {
  private readonly began = new Set<string>();

  constructor(private readonly isUsed: (id: string) => boolean = () => false) {}

  /** Remembers a new id; false when it is already in use (by either side) or there are too many. */
  begin(id: string): boolean {
    if (this.began.has(id) || this.isUsed(id) || this.began.size >= MAX_STUDENT_STROKES) {
      return false;
    }
    this.began.add(id);
    return true;
  }

  has(id: string): boolean {
    return this.began.has(id);
  }
}

/**
 * Whether the studio keeps a student's message. Strokes are dropped when the switch is off, the
 * main source cannot be drawn on, the stroke names another page, or the student sends too fast.
 * Only strokes of the student's own layer are allowed, and never `stroke.clear`.
 */
export function acceptStudentMessage(
  message: DataChannelMessage,
  gate: PenGate,
  limiter: PointRateLimiter,
  now: number,
  ids: StudentStrokeIds,
): boolean {
  switch (message.type) {
    case 'stroke.begin':
      return (
        gate.allowed &&
        gate.drawingSurface &&
        message.author === 'student' &&
        message.page === gate.page &&
        // The student has one colour, and a stroke cannot be wider than the thickest pen.
        message.color === STUDENT_INK_COLOR &&
        message.width <= MAX_INK_WIDTH &&
        limiter.allow(Math.max(1, message.points.length), now) &&
        ids.begin(message.id)
      );
    case 'stroke.points':
      return (
        gate.allowed &&
        gate.drawingSurface &&
        ids.has(message.id) &&
        limiter.allow(message.points.length, now)
      );
    case 'stroke.end':
      return gate.allowed && gate.drawingSurface && ids.has(message.id);
    case 'stroke.undo':
      return message.author === 'student';
    default:
      return false;
  }
}
