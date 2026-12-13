import { StrokeBoard, type DataChannelMessage } from '@videdoo/shared';
import { useCallback, useState } from 'react';

/**
 * The ink of the open deck as client-only state. `apply` feeds it slide and stroke messages and
 * bumps `version`, so views know to redraw (the board itself is mutated in place).
 */
export function useInkBoard() {
  const [board] = useState(() => new StrokeBoard());
  const [version, setVersion] = useState(0);

  const apply = useCallback(
    (message: DataChannelMessage): boolean => {
      let changed = false;
      if (message.type === 'slide.open') {
        board.openDeck(message.deckId, message.page);
        changed = true;
      } else if (message.type === 'slide.page') {
        board.setPage(message.page);
        changed = true;
      } else {
        changed = board.apply(message);
      }
      if (changed) setVersion((value) => value + 1);
      return changed;
    },
    [board],
  );

  return { board, version, apply };
}
