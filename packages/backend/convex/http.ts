import { httpRouter } from 'convex/server';
import { internal } from './_generated/api';
import { httpAction } from './_generated/server';

const http = httpRouter();

// The private calendar feed (decision G3): /calendar/<token>.ics. An unknown token is a plain 404.
http.route({
  pathPrefix: '/calendar/',
  method: 'GET',
  handler: httpAction(async (ctx, request) => {
    const match = /^\/calendar\/([A-Za-z0-9-]{16,128})\.ics$/.exec(new URL(request.url).pathname);
    const body = match
      ? await ctx.runQuery(internal.calendar.feedForToken, { token: match[1]! })
      : null;
    if (body === null) return new Response('Not found', { status: 404 });
    return new Response(body, {
      status: 200,
      headers: {
        'Content-Type': 'text/calendar; charset=utf-8',
        'Content-Disposition': 'inline; filename="videdoo.ics"',
        'Cache-Control': 'private, max-age=300',
      },
    });
  }),
});

export default http;
