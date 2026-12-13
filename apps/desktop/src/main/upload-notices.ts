import type { UploadItem } from '@videdoo/shared/desktop-bridge';

/** What the tray and the quit dialog say about the uploads that are not finished. */
export interface UploadSummary {
  count: number;
  /** Bytes uploaded over bytes in total, as a whole percent. */
  percent: number;
  /** The soonest deadline among them, if the server has said. */
  dueAt: number | null;
}

const OPEN: ReadonlySet<UploadItem['state']> = new Set([
  'queued',
  'uploading',
  'paused',
  'waiting',
]);

export function summarizeUploads(items: UploadItem[]): UploadSummary | null {
  const open = items.filter((item) => OPEN.has(item.state));
  if (open.length === 0) return null;
  const total = open.reduce((sum, item) => sum + item.bytesTotal, 0);
  const done = open.reduce((sum, item) => sum + item.bytesUploaded, 0);
  const dues = open.map((item) => item.dueAt).filter((due): due is number => due !== null);
  return {
    count: open.length,
    percent: total === 0 ? 0 : Math.min(100, Math.floor((done / total) * 100)),
    dueAt: dues.length === 0 ? null : Math.min(...dues),
  };
}

export type UploadNotice =
  | { kind: 'started'; lessonId: string; dueAt: number }
  | { kind: 'done'; lessonId: string; late: boolean }
  | { kind: 'failed'; lessonId: string };

/**
 * Which desktop notifications a change of the upload list calls for: one when an upload starts
 * (with its deadline), one when it is done, one when it needs attention. `announced` remembers
 * what was said, so progress updates and a retry do not repeat it.
 */
export function noticesFor(
  previous: ReadonlyMap<string, UploadItem>,
  next: UploadItem[],
  announced: Set<string>,
): UploadNotice[] {
  const notices: UploadNotice[] = [];
  for (const item of next) {
    const before = previous.get(item.lessonId);
    if (item.state === 'uploading' && item.dueAt !== null && !announced.has(item.lessonId)) {
      announced.add(item.lessonId);
      notices.push({ kind: 'started', lessonId: item.lessonId, dueAt: item.dueAt });
    }
    if (item.state === 'done' && before && before.state !== 'done') {
      notices.push({ kind: 'done', lessonId: item.lessonId, late: item.late });
    }
    if (item.state === 'failed' && before && before.state !== 'failed') {
      notices.push({ kind: 'failed', lessonId: item.lessonId });
    }
  }
  return notices;
}
