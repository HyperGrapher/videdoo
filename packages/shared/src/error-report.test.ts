import { describe, expect, it } from 'vitest';
import { hasErrorTracking, scrubErrorEvent, scrubText, scrubUrl } from './error-report';

describe('scrubUrl', () => {
  it('drops the query, the fragment and credentials', () => {
    expect(scrubUrl('https://app.example.com/lesson/abc?code=123#x')).toBe(
      'https://app.example.com/lesson/abc',
    );
    expect(scrubUrl('https://user:pw@app.example.com/app')).toBe('https://app.example.com/app');
  });

  it('replaces ids and tokens in the path', () => {
    expect(scrubUrl('https://app.example.com/studio/k172adgsznnze4xxdtpk1snyy18m1y86')).toBe(
      'https://app.example.com/studio/:id',
    );
    expect(scrubUrl('https://x.example/api/calendar/0123456789abcdef0123456789abcdef.ics')).toBe(
      'https://x.example/api/calendar/:id',
    );
  });

  it('keeps custom schemes, without their query', () => {
    expect(scrubUrl('videdoo://auth?code=123')).toBe('videdoo://auth');
  });

  it('copes with text that is not a URL', () => {
    expect(scrubUrl('/app/wallet?x=1')).toBe('/app/wallet');
  });
});

describe('scrubText', () => {
  it('hides e-mail addresses', () => {
    expect(scrubText('Failed for ela+test@example.com at 10:00')).toBe(
      'Failed for [email] at 10:00',
    );
  });
});

describe('scrubErrorEvent', () => {
  const event = {
    user: { id: '1', email: 'ela@example.com' },
    extra: { note: 'private' },
    request: {
      url: 'https://app.example.com/lesson/k172adgsznnze4xxdtpk1snyy18m1y86?token=abc',
      headers: { cookie: 'secret' },
      cookies: { a: 'b' },
      data: 'body',
      query_string: 'token=abc',
    },
    message: 'Could not send to ela@example.com',
    exception: { values: [{ value: 'Boom for ela@example.com' }, {}] },
    breadcrumbs: [
      { category: 'console', message: 'user typed secret' },
      { category: 'ui.input', message: 'input' },
      {
        category: 'navigation',
        data: { from: '/a?x=1', to: 'https://a.example/b?y=2', other: 'z' },
      },
      { category: 'fetch', message: 'GET', data: { url: 'https://c.example/q?s=1', body: 'x' } },
    ],
  };

  it('removes the user, extras, headers, cookies and bodies', () => {
    const out = scrubErrorEvent(event);
    expect(out.user).toBeUndefined();
    expect(out.extra).toBeUndefined();
    expect(out.request).toEqual({ url: 'https://app.example.com/lesson/:id' });
  });

  it('scrubs messages and exception texts', () => {
    const out = scrubErrorEvent(event);
    expect(out.message).toBe('Could not send to [email]');
    expect(out.exception?.values?.[0]?.value).toBe('Boom for [email]');
  });

  it('keeps navigation and requests only, without their details', () => {
    const out = scrubErrorEvent(event);
    expect(out.breadcrumbs).toEqual([
      { category: 'navigation', data: { from: '/a', to: 'https://a.example/b' } },
      { category: 'fetch', message: 'GET', data: { url: 'https://c.example/q' } },
    ]);
  });

  it('does not change the event it was given', () => {
    const copy = JSON.parse(JSON.stringify(event)) as typeof event;
    scrubErrorEvent(event);
    expect(event).toEqual(copy);
  });
});

describe('hasErrorTracking', () => {
  it('needs a DSN shaped like one', () => {
    expect(hasErrorTracking(undefined)).toBe(false);
    expect(hasErrorTracking('')).toBe(false);
    expect(hasErrorTracking('not a dsn')).toBe(false);
    expect(hasErrorTracking('https://abc123@o1.ingest.sentry.io/42')).toBe(true);
  });
});
