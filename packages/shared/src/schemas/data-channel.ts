import { z } from 'zod';
import { INK_COLOR_PATTERN, MAX_INK_WIDTH, MIN_INK_WIDTH } from '../ink';

/**
 * Data channel `"lesson"` (plan/05): ordered, reliable, JSON. Every message has a `type` and a
 * version `v`. Slides, strokes and the notebook arrive in M7 and later; the messages for them are
 * declared here so both sides agree on the shape from the start.
 */
export const DATA_CHANNEL_LABEL = 'lesson';
export const DATA_CHANNEL_VERSION = 1;
export const CHAT_MAX_CHARS = 1000;

const base = { v: z.literal(DATA_CHANNEL_VERSION) };

const point = z.tuple([z.number(), z.number(), z.number(), z.number()]);
const author = z.enum(['teacher', 'student']);

export const dataChannelMessageSchema = z.discriminatedUnion('type', [
  z.object({
    ...base,
    type: z.literal('slide.open'),
    deckId: z.string(),
    page: z.number().int().min(1),
    pageCount: z.number().int().min(1),
  }),
  z.object({ ...base, type: z.literal('slide.page'), page: z.number().int().min(1) }),
  z.object({
    ...base,
    type: z.literal('stroke.begin'),
    id: z.string(),
    /** The page the stroke is drawn on. A student always names it; the studio drops a mismatch. */
    page: z.number().int().min(1).optional(),
    author,
    tool: z.enum(['pen', 'highlighter', 'eraser']),
    color: z.string().regex(INK_COLOR_PATTERN),
    width: z.number().min(MIN_INK_WIDTH).max(MAX_INK_WIDTH),
    points: z.array(point).max(200),
  }),
  z.object({
    ...base,
    type: z.literal('stroke.points'),
    id: z.string(),
    points: z.array(point).max(200),
  }),
  z.object({ ...base, type: z.literal('stroke.end'), id: z.string() }),
  z.object({
    ...base,
    type: z.literal('stroke.clear'),
    page: z.number().int().min(1),
    scope: z.enum(['all', 'student']),
  }),
  z.object({ ...base, type: z.literal('stroke.undo'), author, id: z.string() }),
  z.object({
    ...base,
    type: z.literal('chat'),
    id: z.string().min(1).max(64),
    text: z.string().min(1).max(CHAT_MAX_CHARS),
    at: z.number(),
  }),
  z.object({
    ...base,
    type: z.literal('state'),
    layout: z.string().max(40),
    screenShare: z.boolean(),
    recording: z.boolean(),
    studentPen: z.boolean(),
  }),
  z.object({ ...base, type: z.literal('quality'), mode: z.enum(['full', 'audio_only']) }),
  z.object({ ...base, type: z.literal('ping'), at: z.number(), reply: z.boolean().optional() }),
]);

export type DataChannelMessage = z.infer<typeof dataChannelMessageSchema>;

/** Parses a received string; anything malformed or of an unknown type is dropped (null). */
export function parseDataChannelMessage(raw: unknown): DataChannelMessage | null {
  if (typeof raw !== 'string' || raw.length > 64_000) return null;
  try {
    const result = dataChannelMessageSchema.safeParse(JSON.parse(raw));
    return result.success ? result.data : null;
  } catch {
    return null;
  }
}

export function encodeDataChannelMessage(message: DataChannelMessage): string {
  return JSON.stringify(message);
}
