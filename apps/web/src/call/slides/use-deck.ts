import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { createBoardDeck, loadImageDeck, loadPdfDeck, type DeckHandle } from '@videdoo/media';
import { parseBoardDeckId } from '@videdoo/shared';
import { useQuery } from 'convex/react';
import { useEffect, useState } from 'react';
import { ensurePdfWorker } from './pdf-worker';

export interface OpenDeck {
  deckId: string;
  page: number;
  pageCount: number;
}

export interface DeckView {
  deck: DeckHandle | null;
  /** The current page rendered at `RENDER_WIDTH`. */
  bitmap: ImageBitmap | null;
  aspect: number;
  failed: boolean;
}

/** Pages are rendered once at this width and scaled by the canvas, so slides stay sharp. */
export const RENDER_WIDTH = 1600;

/**
 * Loads the deck named by `slide.open` and renders its current page. Library decks come through a
 * signed URL from Convex (`slides.forLesson`); boards are drawn locally.
 */
export function useDeck(lessonId: Id<'lessons'>, open: OpenDeck | null): DeckView {
  const boardKind = open ? parseBoardDeckId(open.deckId) : null;
  const libraryId = open && !boardKind ? (open.deckId as Id<'slideDecks'>) : null;
  const source = useQuery(
    api.slides.forLesson,
    libraryId ? { lessonId, deckId: libraryId } : 'skip',
  );
  const [loaded, setLoaded] = useState<{ key: string; deck: DeckHandle } | null>(null);
  const [rendered, setRendered] = useState<{
    key: string;
    bitmap: ImageBitmap;
    aspect: number;
  } | null>(null);
  const [failedKey, setFailedKey] = useState<string | null>(null);

  const deckKey = open ? `${open.deckId}|${source?.url ?? ''}` : '';
  const loadable = Boolean(open && (boardKind || source));
  const pageCount = open?.pageCount ?? 1;

  // Load (or create) the deck when a different one is opened.
  useEffect(() => {
    if (!open || !loadable) return;
    let cancelled = false;
    let handle: DeckHandle | null = null;
    const start = async () => {
      try {
        if (boardKind) {
          handle = createBoardDeck(boardKind, pageCount);
        } else if (source) {
          if (source.kind === 'pdf') await ensurePdfWorker();
          handle =
            source.kind === 'pdf' ? await loadPdfDeck(source.url) : await loadImageDeck(source.url);
        }
        if (cancelled || !handle) {
          handle?.destroy();
          return;
        }
        setLoaded({ key: deckKey, deck: handle });
      } catch {
        if (!cancelled) setFailedKey(deckKey);
      }
    };
    void start();
    return () => {
      cancelled = true;
      handle?.destroy();
    };
    // A board grows with "New page"; the same board handle is kept and told the new count below.
    // oxlint-disable-next-line react-hooks/exhaustive-deps
  }, [deckKey, loadable, boardKind]);

  const deck = loaded && loaded.key === deckKey ? loaded.deck : null;
  const page = open?.page ?? 1;
  useEffect(() => {
    if (!deck) return;
    while (deck.addPage && deck.pageCount < pageCount) deck.addPage();
    let cancelled = false;
    const key = `${deckKey}|${page}|${pageCount}`;
    void (async () => {
      try {
        const [bitmap, aspect] = await Promise.all([
          deck.render(page, RENDER_WIDTH),
          deck.aspect(page),
        ]);
        if (cancelled) bitmap.close();
        else setRendered({ key, bitmap, aspect });
      } catch {
        if (!cancelled) setFailedKey(deckKey);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [deck, deckKey, page, pageCount]);

  const current = rendered && rendered.key === `${deckKey}|${page}|${pageCount}` ? rendered : null;
  return {
    deck,
    bitmap: current?.bitmap ?? null,
    aspect: current?.aspect ?? 16 / 9,
    failed: failedKey === deckKey && open !== null,
  };
}
