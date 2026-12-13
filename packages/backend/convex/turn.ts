import { v } from 'convex/values';
import { HOUR_MS } from '@videdoo/shared';
import { internal } from './_generated/api';
import { action, internalQuery } from './_generated/server';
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

/** Who may ask for credentials, and how long they must last: the lesson plus an hour. */
export const authorize = internalQuery({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }) => {
    const user = await requireUser(ctx);
    const { lesson } = await loadParticipant(ctx, lessonId, user);
    if (lesson.status !== 'confirmed' && lesson.status !== 'live') throw lessonError('ROOM_CLOSED');
    const { window } = await windowOf(ctx, lesson);
    if (Date.now() > window.signalsUntil) throw lessonError('ROOM_CLOSED');
    return { validUntil: window.signalsUntil + HOUR_MS };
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
 * Short-lived ICE servers for one lesson (plan/05 "Connection"): STUN plus Cloudflare TURN over UDP,
 * TCP and TLS 443, valid until an hour after the signaling window. The keys never leave the server;
 * the client gets only the temporary username and credential. Without the Cloudflare keys, or when
 * the API fails, it answers with public STUN and `turn: false`, so a dev setup still connects.
 */
export const credentials = action({
  args: { lessonId: v.id('lessons') },
  handler: async (ctx, { lessonId }): Promise<{ iceServers: IceServer[]; turn: boolean }> => {
    const { validUntil } = await ctx.runQuery(internal.turn.authorize, { lessonId });
    const keyId = process.env.CF_TURN_KEY_ID;
    const token = process.env.CF_TURN_API_TOKEN;
    if (!keyId || !token) return { iceServers: FALLBACK_ICE_SERVERS, turn: false };
    const ttl = Math.max(3600, Math.ceil((validUntil - Date.now()) / 1000));
    try {
      const response = await fetch(
        `${TURN_API}/${encodeURIComponent(keyId)}/credentials/generate-ice-servers`,
        {
          method: 'POST',
          headers: { authorization: `Bearer ${token}`, 'content-type': 'application/json' },
          body: JSON.stringify({ ttl }),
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
  },
});
