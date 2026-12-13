import { configurePdfWorker } from '@videdoo/media';
// Vite turns the `?url` import into the file's address; the linter cannot resolve that suffix.
// oxlint-disable-next-line import/default
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url';

let configured: Promise<void> | null = null;

/** pdf.js renders PDFs in its own worker; the app serves that file and tells pdf.js where it is. */
export function ensurePdfWorker(): Promise<void> {
  configured ??= configurePdfWorker(workerUrl);
  return configured;
}
