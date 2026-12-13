import { v } from 'convex/values';
import { HOUR_MS, MINUTE_MS } from '@videdoo/shared';
import { internal } from './_generated/api';
import { action, internalMutation } from './_generated/server';
import { requireUser } from './lib/auth';
import { loadParticipant, windowOf } from './lib/callOps';
import { lessonError } from './lib/lessonOps';

export interface IceServer {
  urls: string[];
  username?: string;
  credential?: string;
}

/** Public STUN only: calls work on most networks, but cannot get through strict firewalls. */
export const FALLBACK_ICE_SERVERS: IceServer[] = [
  { urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] },
];

const TURN_API = 'https://rtc.live.cloudflare.com/v1/turn/keys';
const REQUEST_TIMEOUT_MS = 8_000;

/** Credentials can be fetched from this long before the room opens (a device check, a slow start). */
export const TURN_EARLY_MS = 5 * MINUTE_MS;
/** How long past the signaling window the credentials last, and the longest they ever last. */
export const TURN_TAIL_MS = HOUR_MS;
export const TURN_MAX_TTL_MS = 4 * HOUR_MS;
/** Requests one person may make per lesson (a reload or two, a reconnect). */
export const TURN_MAX_REQUESTS = 10;

/** The credentials' lifetime in seconds: until an hour after the signaling window, at most 4 hours. */
export function turnTtlSeconds(signalsUntil: number, now: number): number {
  const ms = Math.min(signalsUntil - now + TURN_TAIL_MS, TURN_MAX_TTL_MS);
  return Math.max(60, Math.ceil(ms / 1000));
}

/**
 * Who may ask for credentials, and how long they last. Only from shortly before the room opens
 * until the signaling window ends, and at most 10 times per person and lesson: TURN relays
 * traffic at videdoo's cost, so credentials must not be a free relay for weeks.
 */
export const authorize = internalMutation({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'confirmed' && lesson.status !== 'live') throw lessonError('ROOM_CLOSED');
    const { window } = await windowOf(ctx, lesson);
    const now = Date.now();
    if (now > window.signalsUntil) throw lessonError('ROOM_CLOSED');
    if (now < window.opensAt - TURN_EARLY_MS) throw lessonError('ROOM_NOT_OPEN');
    const earlier = await ctx.db
      .query('turnRequests')
      .withIndex('by_lesson_user', (q) => q.eq('lessonId', lessonId).eq('userId', user._id))
      .take(TURN_MAX_REQUESTS);
    if (earlier.length >= TURN_MAX_REQUESTS) throw lessonError('TOO_MANY_REQUESTS');
    await ctx.db.insert('turnRequests', { lessonId, userId: user._id, at: now });
    return { ttlSeconds: turnTtlSeconds(window.signalsUntil, now) };
  },
});

/** Turns Cloudflare's answer into a list of ICE servers; the API has had two shapes. */
export function parseIceServers(body: unknown): IceServer[] {
  const raw = (body as { iceServers?: unknown } | null)?.iceServers;
  const list = Array.isArray(raw) ? raw : raw ? [raw] : [];
  const servers: IceServer[] = [];
  for (const entry of list) {
    const item = entry as { urls?: unknown; username?: unknown; credential?: unknown };
    const urls = Array.isArray(item.urls)
      ? item.urls
      : typeof item.urls === 'string'
        ? [item.urls]
        : [];
    const clean = urls.filter((url): url is string => typeof url === 'string');
    if (clean.length === 0) continue;
    servers.push({
      urls: clean,
      ...(typeof item.username === 'string' ? { username: item.username } : {}),
      ...(typeof item.credential === 'string' ? { credential: item.credential } : {}),
    });
  }
  return servers;
}

/**
 * Asks Cloudflare for temporary ICE servers (STUN plus TURN over UDP, TCP and TLS 443) valid for
 * `ttlSeconds`. Without the Cloudflare keys, or when the API fails, it answers with public STUN
 * and `turn: false`, so a dev setup still connects. The keys never leave the server.
 */
export async function requestIceServers(
  ttlSeconds: number,
): Promise<{ iceServers: IceServer[]; turn: boolean }> {
  const keyId = process.env.CF_TURN_KEY_ID;
  const token = process.env.CF_TURN_API_TOKEN;
  if (!keyId || !token) return { iceServers: FALLBACK_ICE_SERVERS, turn: false };
  try {
    const response = await fetch(
      `${TURN_API}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
        body: JSON.stringify({ ttl: ttlSeconds }),
        signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
      },
    );
    if (!response.ok) return { iceServers: FALLBACK_ICE_SERVERS, turn: false };
    const iceServers = parseIceServers(await response.json());
    if (iceServers.length === 0) return { iceServers: FALLBACK_ICE_SERVERS, turn: false };
    return { iceServers, turn: iceServers.some((server) => server.username !== undefined) };
  } catch {
    return { iceServers: FALLBACK_ICE_SERVERS, turn: false };
  }
}

/**
 * Short-lived ICE servers for one lesson (plan/05 "Connection"): valid until an hour after the
 * signaling window (at most 4 hours), from 5 minutes before the room opens, 10 requests per person
 * and lesson. The client gets only the temporary username and credential.
 */
export const credentials = action({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }): Promise<{ iceServers: IceServer[]; turn: boolean }> => {
    const { ttlSeconds } = await ctx.runMutation(internal.turn.authorize, { lessonId });
    return await requestIceServers(ttlSeconds);
  },
});
