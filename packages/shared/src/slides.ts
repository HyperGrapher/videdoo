/** The slide library and board decks (plan/05 "Slides" and "Whiteboard pages", decision L4). */

export const SLIDE_DECK_KINDS = ['pdf', 'image'] as const;
export type SlideDeckKind = (typeof SLIDE_DECK_KINDS)[number];

export const SLIDE_UPLOAD_RULES: Record<
  SlideDeckKind,
  { contentTypes: readonly string[]; maxBytes: number }
> = {
  pdf: { contentTypes: ['application/pdf'], maxBytes: 25 * 1024 * 1024 },
  image: { contentTypes: ['image/png', 'image/jpeg', 'image/webp'], maxBytes: 10 * 1024 * 1024 },
};

export const MAX_DECK_PAGES = 300;
export const MAX_DECKS_PER_TEACHER = 100;
export const SLIDE_UPLOADS_PER_DAY = 30;
export const DECK_TITLE_MAX = 80;

export function deckKindFor(contentType: string): SlideDeckKind | null {
  for (const kind of SLIDE_DECK_KINDS) {
    if (SLIDE_UPLOAD_RULES[kind].contentTypes.includes(contentType)) return kind;
  }
  return null;
}

export function checkSlideUpload(contentType: string, size: number): 'ok' | 'type' | 'size' {
  const kind = deckKindFor(contentType);
  if (!kind) return 'type';
  if (!Number.isInteger(size) || size <= 0 || size > SLIDE_UPLOAD_RULES[kind].maxBytes)
    return 'size';
  return 'ok';
}

/** Boards have no file: the page is drawn by the room itself. */
export const BOARD_KINDS = ['blank', 'lined', 'squared'] as const;
export type BoardKind = (typeof BOARD_KINDS)[number];

export const BOARD_PREFIX = 'board:';

export function boardDeckId(kind: BoardKind): string {
  return `${BOARD_PREFIX}${kind}`;
}

export function parseBoardDeckId(deckId: string): BoardKind | null {
  if (!deckId.startsWith(BOARD_PREFIX)) return null;
  const kind = deckId.slice(BOARD_PREFIX.length);
  return (BOARD_KINDS as readonly string[]).includes(kind) ? (kind as BoardKind) : null;
}

/** What the main source is while a deck is open: only these can be drawn on by the student. */
export type DeckSurface = 'slides' | 'board' | 'image';

export function surfaceOf(deckId: string, kind: SlideDeckKind | null): DeckSurface {
  if (parseBoardDeckId(deckId)) return 'board';
  return kind === 'image' ? 'image' : 'slides';
}
