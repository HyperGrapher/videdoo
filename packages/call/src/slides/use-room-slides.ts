import type { Id } from '@videdoo/backend/dataModel';
import type { DataChannelMessage } from '@videdoo/shared';
import { useEffect, useState } from 'react';
import { useDeck, type OpenDeck } from './use-deck';
import { useInkBoard } from './use-ink-board';

interface MessageSource {
  subscribe: (listener: (message: DataChannelMessage) => void) => () => void;
}

/**
 * What the student room shows of the teacher's deck: which deck and page are open (from
 * `slide.open` and `slide.page`), the page rendered by the page itself, and the ink of both
 * people (from `stroke.*`).
 */
export function useRoomSlides(call: MessageSource, lessonId: Id<'lessons'>) {
  const ink = useInkBoard();
  const [open, setOpen] = useState<OpenDeck | null>(null);
  const { apply } = ink;

  useEffect(
    () =>
      call.subscribe((message) => {
        if (message.type === 'slide.open') {
          setOpen({ deckId: message.deckId, page: message.page, pageCount: message.pageCount });
          apply(message);
        } else if (message.type === 'slide.page') {
          setOpen((current) => (current ? { ...current, page: message.page } : current));
          apply(message);
        } else if (message.type.startsWith('stroke.')) {
          apply(message);
        }
      }),
    [call, apply],
  );

  const view = useDeck(lessonId, open);
  return { open, view, ink };
}
