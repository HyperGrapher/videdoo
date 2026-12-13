import { ConvexHttpClient } from 'convex/browser';

/** The deployment the app was built for and the key to call its internal dev functions. */
export const hasConvex = Boolean(
  process.env['VITE_CONVEX_URL'] && process.env['CONVEX_DEPLOY_KEY'],
);

let client: ConvexHttpClient | null = null;

/** Calls an internal `devTools:*` function (needs DEV_TOOLS=on on the deployment, as the local backend has). */
export async function convexRun(fn: string, args: Record<string, unknown>): Promise<unknown> {
  if (!client) {
    client = new ConvexHttpClient(process.env['VITE_CONVEX_URL'] ?? '', { logger: false });
    // Not in the public types, but how `convex run` itself calls internal functions.
    (client as unknown as { setAdminAuth(key: string): void }).setAdminAuth(
      process.env['CONVEX_DEPLOY_KEY'] ?? '',
    );
  }
  return await client.mutation(fn as never, args as never);
}
