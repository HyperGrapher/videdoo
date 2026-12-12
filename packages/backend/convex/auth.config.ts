import type { AuthConfig } from 'convex/server';

// CLERK_JWT_ISSUER_DOMAIN is set on each Convex deployment (dashboard or `npx convex env set`):
// the Clerk Frontend API URL of that environment's Clerk instance. `convex` is the JWT template name.
export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: 'convex',
    },
  ],
} satisfies AuthConfig;
