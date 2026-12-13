import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import { loadPdfDeck } from '@videdoo/media';
import {
  BOARD_KINDS,
  DECK_TITLE_MAX,
  MAX_DECK_PAGES,
  SLIDE_UPLOAD_RULES,
  checkSlideUpload,
  deckKindFor,
} from '@videdoo/shared';
import { useMutation, useQuery } from 'convex/react';
import { ChevronLeft, ChevronRight, Plus, Trash2, Upload } from 'lucide-react';
import { useRef, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { Button } from '@videdoo/ui/components/ui/button';
import { errorCode, errorData } from '../lib/errors';
import { putFile } from '../lib/upload';
import { ensurePdfWorker } from '../slides/pdf-worker';
import type { Studio } from './use-studio';

const ACCEPT = [
  ...SLIDE_UPLOAD_RULES.pdf.contentTypes,
  ...SLIDE_UPLOAD_RULES.image.contentTypes,
].join(',');

/** The pages of a PDF, counted in the browser, so the library knows the size before saving. */
async function countPages(file: File): Promise<number> {
  if (deckKindFor(file.type) !== 'pdf') return 1;
  await ensurePdfWorker();
  const url = URL.createObjectURL(file);
  try {
    const deck = await loadPdfDeck(url);
    const count = deck.pageCount;
    deck.destroy();
    return count;
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** The teacher's slide library (decision S2) and the controls for the deck on show. */
export function SlidePanel({ studio }: { studio: Studio }) {
  const { t } = useTranslation('common');
  const decks = useQuery(api.slides.mine);
  const createUploadUrl = useMutation(api.slides.createUploadUrl);
  const register = useMutation(api.slides.register);
  const remove = useMutation(api.slides.remove);
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const { open, goToPage, newPage, openDeck, openBoard, closeDeck } = studio;

  const fail = (failure: unknown, fallback: string) => {
    const code = errorCode(failure);
    const reason = errorData(failure)['reason'];
    setError(
      t(
        `call.slides.errors.${
          code === 'UPLOAD_LIMIT'
            ? 'DAILY_LIMIT'
            : code === 'LIBRARY_FULL'
              ? 'LIBRARY_FULL'
              : code === 'INVALID_UPLOAD'
                ? reason === 'size'
                  ? 'UPLOAD_TOO_LARGE'
                  : 'UPLOAD_TYPE'
                : fallback
        }`,
      ),
    );
  };

  const upload = async (file: File) => {
    setError(null);
    const verdict = checkSlideUpload(file.type, file.size);
    if (verdict !== 'ok') {
      setError(t(`call.slides.errors.${verdict === 'size' ? 'UPLOAD_TOO_LARGE' : 'UPLOAD_TYPE'}`));
      return;
    }
    setBusy(true);
    try {
      const pageCount = await countPages(file);
      if (pageCount > MAX_DECK_PAGES) {
        setError(t('call.slides.errors.TOO_MANY_PAGES'));
        return;
      }
      const target = await createUploadUrl({ contentType: file.type, size: file.size });
      await putFile(target.url, target.headers, file, () => {});
      await register({
        key: target.key,
        contentType: file.type,
        size: file.size,
        title: file.name.replace(/\.[^.]+$/, '').slice(0, DECK_TITLE_MAX) || file.name,
        pageCount,
      });
    } catch (failure) {
      fail(failure, 'UNKNOWN');
    } finally {
      setBusy(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <section aria-label={t('call.slides.library')} className="flex flex-col gap-3">
      {open ? (
        <div
          className="flex flex-wrap items-center gap-2 rounded-lg border p-2"
          data-testid="slide-controls"
        >
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={t('call.slides.previous')}
            aria-keyshortcuts="ArrowLeft"
            data-testid="slide-prev"
            disabled={open.page <= 1}
            onClick={() => goToPage(open.page - 1)}
          >
            <ChevronLeft />
          </Button>
          <output className="text-sm tabular-nums" data-testid="slide-page">
            {t('call.slides.page', { page: open.page, count: open.pageCount })}
          </output>
          <Button
            type="button"
            size="icon"
            variant="outline"
            aria-label={t('call.slides.next')}
            aria-keyshortcuts="ArrowRight"
            data-testid="slide-next"
            disabled={open.page >= open.pageCount}
            onClick={() => goToPage(open.page + 1)}
          >
            <ChevronRight />
          </Button>
          {open.deckId.startsWith('board:') ? (
            <Button
              type="button"
              size="sm"
              variant="outline"
              data-testid="new-page"
              onClick={newPage}
            >
              <Plus />
              {t('call.slides.newPage')}
            </Button>
          ) : null}
          <Button type="button" size="sm" variant="ghost" onClick={closeDeck}>
            {t('call.slides.close')}
          </Button>
        </div>
      ) : null}

      <div>
        <h3 className="mb-1 text-sm font-medium">{t('call.slides.boards')}</h3>
        <div className="flex flex-wrap gap-2">
          {BOARD_KINDS.map((kind) => (
            <Button
              key={kind}
              type="button"
              size="sm"
              variant="outline"
              data-testid={`open-board-${kind}`}
              onClick={() => openBoard(kind)}
            >
              {t(`call.slides.board.${kind}`)}
            </Button>
          ))}
        </div>
      </div>

      <div>
        <div className="mb-1 flex items-center justify-between gap-2">
          <h3 className="text-sm font-medium">{t('call.slides.library')}</h3>
          <Button
            type="button"
            size="sm"
            variant="outline"
            disabled={busy}
            data-testid="upload-slides"
            onClick={() => input.current?.click()}
          >
            <Upload />
            {t(busy ? 'call.slides.uploading' : 'call.slides.upload')}
          </Button>
          <input
            ref={input}
            type="file"
            accept={ACCEPT}
            className="sr-only"
            tabIndex={-1}
            aria-label={t('call.slides.upload')}
            data-testid="slides-file"
            onChange={(event) => {
              const file = event.target.files?.[0];
              if (file) void upload(file);
            }}
          />
        </div>
        <p className="mb-2 text-xs text-muted-foreground">{t('call.slides.uploadHint')}</p>
        {error ? (
          <p role="alert" className="mb-2 text-sm text-destructive" data-testid="slides-error">
            {error}
          </p>
        ) : null}
        {decks && decks.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t('call.slides.empty')}</p>
        ) : null}
        <ul className="flex flex-col gap-1" data-testid="slide-library">
          {(decks ?? []).map((deck) => (
            <li
              key={deck.id}
              className="flex items-center justify-between gap-2 rounded-lg border px-2 py-1.5"
            >
              <span className="min-w-0 truncate text-sm">
                {deck.title}
                <span className="ml-2 text-xs text-muted-foreground">
                  {t('call.slides.pages', { count: deck.pageCount })}
                </span>
              </span>
              <span className="flex shrink-0 items-center gap-1">
                <Button
                  type="button"
                  size="sm"
                  variant={open?.deckId === deck.id ? 'secondary' : 'outline'}
                  data-testid="open-deck"
                  onClick={() => openDeck(deck.id, deck.pageCount)}
                >
                  {t(open?.deckId === deck.id ? 'call.slides.opened' : 'call.slides.open')}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`${t('call.slides.delete')}: ${deck.title}`}
                  onClick={() => void remove({ deckId: deck.id as Id<'slideDecks'> })}
                >
                  <Trash2 />
                </Button>
              </span>
            </li>
          ))}
        </ul>
      </div>
    </section>
  );
}
