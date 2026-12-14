import { useState } from 'react';
import type { ChatItem } from './use-lesson-chat';

/**
 * The side panel's tab and how many of the other person's messages came in while it was not on
 * Chat. `seen` is set when the person leaves the chat tab, so nothing runs in an effect.
 */
export function useChatUnread<T extends string>(items: ChatItem[], initial: T) {
  const [tab, setTab] = useState<string>(initial);
  const [seen, setSeen] = useState(0);
  const theirs = items.filter((item) => !item.mine).length;
  return {
    tab,
    onTabChange: (next: string) => {
      if (tab === 'chat' && next !== 'chat') setSeen(theirs);
      setTab(next);
    },
    unread: tab === 'chat' ? 0 : Math.max(0, theirs - seen),
  };
}
