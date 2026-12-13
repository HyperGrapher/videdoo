import { api } from '@videdoo/backend/api';
import type { Id } from '@videdoo/backend/dataModel';
import type { DataChannelMessage } from '@videdoo/shared';
import { useMutation, useQuery } from 'convex/react';
import { useCallback, useEffect, useMemo, useState } from 'react';

export interface ChatItem {
  clientId: string;
  author: 'teacher' | 'student';
  mine: boolean;
  text: string;
  at: number;
}

interface Channel {
  subscribe: (listener: (message: DataChannelMessage) => void) => () => void;
  send: (message: { type: 'chat'; id: string; text: string; at: number }) => boolean;
}

/**
 * Lesson chat (decision L3). The sender saves the message in Convex and then sends the saved,
 * filtered text over the data channel, so the other side sees it at once. Everything saved comes
 * back through the query, so a reload shows the whole chat.
 */
export function useLessonChat(
  lessonId: Id<'lessons'>,
  side: 'teacher' | 'student',
  channel: Channel,
) {
  const saved = useQuery(api.lessonChat.list, { lessonId });
  const save = useMutation(api.lessonChat.send);
  const [live, setLive] = useState<ChatItem[]>([]);
  const [notice, setNotice] = useState<'blocked' | null>(null);
  const other = side === 'teacher' ? 'student' : 'teacher';
  const { subscribe } = channel;

  useEffect(
    () =>
      subscribe((message) => {
        if (message.type !== 'chat') return;
        setLive((items) =>
          items.some((item) => item.clientId === message.id)
            ? items
            : [
                ...items,
                {
                  clientId: message.id,
                  author: other,
                  mine: false,
                  text: message.text,
                  at: message.at,
                },
              ],
        );
      }),
    [subscribe, other],
  );

  const items = useMemo<ChatItem[]>(() => {
    const byId = new Map<string, ChatItem>();
    for (const row of saved ?? []) byId.set(row.clientId, row);
    for (const item of live) if (!byId.has(item.clientId)) byId.set(item.clientId, item);
    return [...byId.values()].sort((a, b) => a.at - b.at);
  }, [saved, live]);

  const send = useCallback(
    async (text: string) => {
      const clientId = crypto.randomUUID();
      const result = await save({ lessonId, clientId, text });
      setNotice(result.blocked ? 'blocked' : null);
      channel.send({ type: 'chat', id: clientId, text: result.text, at: result.at });
    },
    [save, lessonId, channel],
  );

  return { items, send, notice };
}
