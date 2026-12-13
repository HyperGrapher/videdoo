// @vitest-environment jsdom
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { I18nextProvider } from 'react-i18next';
import { describe, expect, it, vi } from 'vitest';
import { createI18n } from '@videdoo/i18n';
import type { UploadItem } from '@videdoo/shared/desktop-bridge';

let push: (items: UploadItem[]) => void = () => undefined;
let initial: UploadItem[] = [];
vi.mock('../lib/bridge', () => ({
  bridge: {
    uploads: {
      list: () => Promise.resolve(initial),
      onProgress: (callback: (items: UploadItem[]) => void) => {
        push = callback;
        return () => undefined;
      },
    },
  },
}));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const item = (over: Partial<UploadItem> = {}): UploadItem => ({
  lessonId: 'l1',
  state: 'uploading',
  bytesTotal: 200,
  bytesUploaded: 50,
  dueAt: Date.UTC(2026, 11, 14, 9, 30),
  late: false,
  error: null,
  doneAt: null,
  ...over,
});

async function render(language: 'en' | 'tr' = 'en') {
  const { UploadsSection } = await import('./uploads');
  const container = document.createElement('div');
  document.body.append(container);
  const root = createRoot(container);
  await act(async () => {
    root.render(
      <I18nextProvider i18n={createI18n(language)}>
        <UploadsSection names={new Map([['l1', 'Ada']])} timeZone="UTC" />
      </I18nextProvider>,
    );
  });
  return { container, root };
}

describe('UploadsSection', () => {
  it('shows nothing when there are no uploads', async () => {
    initial = [];
    const { container, root } = await render();
    expect(container.querySelector('[data-testid="uploads"]')).toBeNull();
    await act(async () => root.unmount());
  });

  it('shows the student, the progress and the deadline, and follows the progress events', async () => {
    initial = [item()];
    const { container, root } = await render();
    expect(container.textContent).toContain('Lesson with Ada');
    expect(container.textContent).toContain('Uploading');
    expect(container.textContent).toContain('25%');
    expect(container.textContent).toContain('Due ');
    const bar = container.querySelector('progress')!;
    expect(bar.value).toBe(25);
    expect(bar.getAttribute('aria-label')).toBe('Lesson with Ada');

    await act(async () => push([item({ bytesUploaded: 150 })]));
    expect(container.querySelector('progress')!.value).toBe(75);
    await act(async () => root.unmount());
  });

  it('says when it is done late, and what a failure needs', async () => {
    initial = [
      item({ state: 'done', late: true, bytesUploaded: 200 }),
      item({ lessonId: 'l2', state: 'failed', error: 'file-missing' }),
      item({ lessonId: 'l3', state: 'waiting', error: 'signed-out' }),
      item({ lessonId: 'l4', state: 'failed', error: 'SOMETHING_NEW' }),
    ];
    const { container, root } = await render();
    const text = container.textContent ?? '';
    expect(text).toContain('Uploaded after the deadline');
    expect(text).toContain('The recording file is no longer on this computer.');
    expect(text).toContain('Sign in again and it goes on.');
    expect(text).toContain('Something went wrong (SOMETHING_NEW).');
    // A finished upload has no deadline line; the others have one except the failed ones.
    expect(container.querySelectorAll('[data-state="done"] progress')[0]).toHaveProperty(
      'value',
      100,
    );
    await act(async () => root.unmount());
  });

  it('is available in Turkish', async () => {
    initial = [item()];
    const { container, root } = await render('tr');
    expect(container.textContent).toContain('Kayıt yüklemeleri');
    expect(container.textContent).toContain('Ada ile ders');
    expect(container.textContent).toContain('%25');
    await act(async () => root.unmount());
  });
});
