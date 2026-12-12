import { ConvexReactClient } from 'convex/react';

let client: ConvexReactClient | null = null;

/** One Convex client per browser tab (and per server process, which never subscribes). */
export function getConvexClient(): ConvexReactClient | null {
  const url = import.meta.env.VITE_CONVEX_URL;
  if (!url) return null;
  client ??= new ConvexReactClient(url, { unsavedChangesWarning: false });
  return client;
}
