import type { AuthConfig } from 'convex/server';

// CLERK_JWT_ISSUER_DOMAIN is set on each Convex deployment (dashboard or `npx convex env set`):
// the Clerk Frontend API URL of that environment's Clerk instance. `convex` is the JWT template name.
//
// The desktop app signs in through desktopAuth.ts: the deployment itself signs short tokens
// (`ctx.auth.signJwt`, ES256), whose public keys are at `${CONVEX_CLOUD_URL}/.well-known/jwks.json`.
const cloudUrl = process.env.CONVEX_CLOUD_URL;

export default {
  providers: [
    {
      domain: process.env.CLERK_JWT_ISSUER_DOMAIN!,
      applicationID: 'convex',
    },
    ...(cloudUrl
      ? [
          {
            type: 'customJwt' as const,
            applicationID: 'videdoo-desktop',
            issuer: cloudUrl,
            jwks: `${cloudUrl}/.well-known/jwks.json`,
            algorithm: 'ES256' as const,
          },
        ]
      : []),
  ],
} satisfies AuthConfig;
