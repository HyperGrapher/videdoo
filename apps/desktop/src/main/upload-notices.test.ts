import { describe, expect, it } from 'vitest';
import type { UploadItem } from '@videdoo/shared/desktop-bridge';
import { noticesFor, summarizeUploads } from './upload-notices';

const item = (over: Partial<UploadItem> = {}): UploadItem => ({
  lessonId: 'a',
  state: 'queued',
  bytesTotal: 100,
  bytesUploaded: 0,
  dueAt: null,
  late: false,
  error: null,
  doneAt: null,
  ...over,
});
const map = (...items: UploadItem[]) => new Map(items.map((entry) => [entry.lessonId, entry]));

describe('summarizeUploads', () => {
  it('is null when nothing is left to upload', () => {
    expect(summarizeUploads([])).toBeNull();
    expect(
      summarizeUploads([item({ state: 'done' }), item({ lessonId: 'b', state: 'failed' })]),
    ).toBeNull();
  });

  it('adds up bytes over the open uploads and takes the soonest deadline', () => {
    const summary = summarizeUploads([
      item({ state: 'uploading', bytesUploaded: 50, dueAt: 900 }),
      item({ lessonId: 'b', state: 'paused', bytesUploaded: 0, dueAt: 500 }),
      item({ lessonId: 'c', state: 'done', bytesUploaded: 100 }),
    ]);
    expect(summary).toEqual({ count: 2, percent: 25, dueAt: 500 });
  });

  it('has no deadline until the server has said one', () => {
    expect(summarizeUploads([item({ state: 'queued' })])).toEqual({
      count: 1,
      percent: 0,
      dueAt: null,
    });
  });
});

describe('noticesFor', () => {
  it('announces an upload once, when its deadline is known', () => {
    const announced = new Set<string>();
    expect(noticesFor(map(), [item({ state: 'uploading' })], announced)).toEqual([]);
    const first = noticesFor(map(), [item({ state: 'uploading', dueAt: 700 })], announced);
    expect(first).toEqual([{ kind: 'started', lessonId: 'a', dueAt: 700 }]);
    expect(noticesFor(map(), [item({ state: 'uploading', dueAt: 700 })], announced)).toEqual([]);
  });

  it('says when an upload is done, with whether it was late, but not for what was already done', () => {
    const announced = new Set<string>(['a']);
    const uploading = item({ state: 'uploading', dueAt: 1 });
    expect(
      noticesFor(map(uploading), [item({ state: 'done', late: true, dueAt: 1 })], announced),
    ).toEqual([{ kind: 'done', lessonId: 'a', late: true }]);
    expect(noticesFor(map(), [item({ state: 'done' })], announced)).toEqual([]);
    expect(noticesFor(map(item({ state: 'done' })), [item({ state: 'done' })], announced)).toEqual(
      [],
    );
  });

  it('says once when an upload needs attention', () => {
    const announced = new Set<string>(['a']);
    const failed = item({ state: 'failed', error: 'file-missing' });
    expect(noticesFor(map(item({ state: 'uploading' })), [failed], announced)).toEqual([
      { kind: 'failed', lessonId: 'a' },
    ]);
    expect(noticesFor(map(failed), [failed], announced)).toEqual([]);
  });
});
