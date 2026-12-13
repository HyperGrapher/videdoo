import {
  DATA_CHANNEL_VERSION,
  type DataChannelMessage,
  type StrokeAuthor,
  type StrokePoint,
  type StrokeTool,
} from '@videdoo/shared';

export interface InkSettings {
  tool: StrokeTool;
  color: string;
  width: number;
}

/**
 * Turns one pointer gesture into `stroke.begin`, `stroke.points` and `stroke.end` messages.
 * Points are batched (the channel is reliable but chatty at 120 Hz pen rates) and each message
 * carries at most 200 points, the limit of the protocol.
 */
export class StrokeInput {
  private pending: StrokePoint[] = [];
  private started = false;
  private flushTimer: ReturnType<typeof setTimeout> | null = null;
  private strokeId = '';

  constructor(
    private readonly author: StrokeAuthor,
    private readonly emit: (message: DataChannelMessage) => void,
    private readonly newId: () => string = () => crypto.randomUUID(),
    private readonly flushMs = 40,
  ) {}

  get activeId(): string | null {
    return this.started ? this.strokeId : null;
  }

  begin(ink: InkSettings, point: StrokePoint, page?: number): string {
    this.strokeId = this.newId();
    this.started = true;
    this.pending = [];
    this.emit({
      v: DATA_CHANNEL_VERSION,
      type: 'stroke.begin',
      id: this.strokeId,
      author: this.author,
      tool: ink.tool,
      color: ink.color,
      width: ink.width,
      page,
      points: [point],
    });
    return this.strokeId;
  }

  move(point: StrokePoint): void {
    if (!this.started) return;
    this.pending.push(point);
    if (this.pending.length >= 200) this.flush();
    else this.flushTimer ??= setTimeout(() => this.flush(), this.flushMs);
  }

  end(): void {
    if (!this.started) return;
    this.flush();
    this.emit({ v: DATA_CHANNEL_VERSION, type: 'stroke.end', id: this.strokeId });
    this.started = false;
  }

  private flush(): void {
    if (this.flushTimer) clearTimeout(this.flushTimer);
    this.flushTimer = null;
    if (!this.started || this.pending.length === 0) return;
    const points = this.pending;
    this.pending = [];
    this.emit({ v: DATA_CHANNEL_VERSION, type: 'stroke.points', id: this.strokeId, points });
  }
}
