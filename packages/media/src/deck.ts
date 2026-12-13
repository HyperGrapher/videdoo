import type { BoardKind, DeckSurface } from '@videdoo/shared';
import { BOARD_ASPECT, drawBoardPage } from './board-pages';

/**
 * One open deck: a PDF, an image or a board. Both sides render pages with this, so a slide is as
 * sharp for the student as for the teacher (plan/05). `render` makes a bitmap of a page at a width.
 */
export interface DeckHandle {
  surface: DeckSurface;
  pageCount: number;
  /** Width over height of a page. */
  aspect(page: number): Promise<number>;
  render(page: number, width: number): Promise<ImageBitmap>;
  /** Boards can grow: "New page". PDFs and images cannot. */
  addPage?(): number;
  destroy(): void;
}

/** The pdf.js worker is a file the app serves; the app tells us its URL once. */
export async function configurePdfWorker(workerSrc: string): Promise<void> {
  const pdfjs = await import('pdfjs-dist');
  pdfjs.GlobalWorkerOptions.workerSrc = workerSrc;
}

function makeCanvas(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  return canvas;
}

export async function loadPdfDeck(url: string): Promise<DeckHandle> {
  const pdfjs = await import('pdfjs-dist');
  const task = pdfjs.getDocument({ url });
  const pdf = await task.promise;
  return {
    surface: 'slides',
    pageCount: pdf.numPages,
    async aspect(page) {
      const view = (await pdf.getPage(page)).getViewport({ scale: 1 });
      return view.width / view.height;
    },
    async render(page, width) {
      const proxy = await pdf.getPage(page);
      const base = proxy.getViewport({ scale: 1 });
      const viewport = proxy.getViewport({ scale: width / base.width });
      const canvas = makeCanvas(viewport.width, viewport.height);
      await proxy.render({ canvas, viewport }).promise;
      return await createImageBitmap(canvas);
    },
    destroy() {
      void task.destroy();
    },
  };
}

export async function loadImageDeck(url: string): Promise<DeckHandle> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Image request failed (${response.status})`);
  const source = await createImageBitmap(await response.blob());
  return {
    surface: 'image',
    pageCount: 1,
    aspect: async () => source.width / source.height,
    async render(_page, width) {
      const canvas = makeCanvas(width, (width * source.height) / source.width);
      canvas.getContext('2d')!.drawImage(source, 0, 0, canvas.width, canvas.height);
      return await createImageBitmap(canvas);
    },
    destroy() {
      source.close();
    },
  };
}

export function createBoardDeck(kind: BoardKind, pageCount = 1): DeckHandle {
  let count = pageCount;
  return {
    surface: 'board',
    get pageCount() {
      return count;
    },
    aspect: async () => BOARD_ASPECT,
    async render(_page, width) {
      const canvas = makeCanvas(width, width / BOARD_ASPECT);
      drawBoardPage(canvas.getContext('2d')!, kind, canvas.width, canvas.height);
      return await createImageBitmap(canvas);
    },
    addPage() {
      count += 1;
      return count;
    },
    destroy() {},
  };
}
