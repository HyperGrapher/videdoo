import { StrokeInput } from '@videdoo/media';
import type { DataChannelMessage, StrokePoint } from '@videdoo/shared';
import { useCallback, useEffect, useRef, useState } from 'react';
import { inkSettings, initialInk, type InkChoice } from './ink-toolbar';

/**
 * The student's drawing (decision S1): strokes are drawn locally first, so there is no wait for the
 * round trip, then sent with `author: "student"` and the page they were drawn on. Undo removes the
 * student's own last stroke.
 */
export function useStudentPen({
  page,
  apply,
  send,
}: {
  page: number | null;
  apply: (message: DataChannelMessage) => boolean;
  send: (message: DataChannelMessage) => boolean;
}) {
  const [ink, setInk] = useState<InkChoice>(() => initialInk('student'));
  const mine = useRef<{ id: string; page: number }[]>([]);
  const inkRef = useRef(ink);
  const pageRef = useRef(page);
  useEffect(() => {
    inkRef.current = ink;
    pageRef.current = page;
  }, [ink, page]);

  const [input] = useState(
    () =>
      new StrokeInput('student', (message) => {
        apply(message);
        send(message);
      }),
  );

  const onPointer = useCallback(
    (phase: 'down' | 'move' | 'up', x: number, y: number, pressure: number) => {
      const point: StrokePoint = [x, y, pressure, Date.now()];
      if (phase === 'down') {
        const current = pageRef.current;
        if (current === null) return;
        const id = input.begin(inkSettings(inkRef.current), point, current);
        if (inkRef.current.tool !== 'eraser') mine.current.push({ id, page: current });
      } else if (phase === 'move') input.move(point);
      else input.end();
    },
    [input],
  );

  const undo = useCallback(() => {
    const last = mine.current.pop();
    if (!last) return;
    const message: DataChannelMessage = {
      v: 1,
      type: 'stroke.undo',
      author: 'student',
      id: last.id,
    };
    apply(message);
    send(message);
  }, [apply, send]);

  return { ink, setInk, onPointer, undo };
}
