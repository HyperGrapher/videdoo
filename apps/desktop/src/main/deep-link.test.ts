import { describe, expect, it } from 'vitest';
import { findDeepLinkArg, parseDeepLink, signInPageUrl } from './deep-link';

const code = 'c'.repeat(43);
const state = 's'.repeat(22);

describe('parseDeepLink', () => {
  it('reads the sign-in link', () => {
    expect(parseDeepLink(`videdoo://auth?code=${code}&state=${state}`)).toEqual({
      type: 'auth',
      code,
      state,
    });
    expect(parseDeepLink(`videdoo://auth/?code=${code}&state=${state}`)?.type).toBe('auth');
  });

  it('reads a lesson link', () => {
    expect(parseDeepLink('videdoo://lesson/k172adgsznnze4xxdtpk1snyy18m1y86')).toEqual({
      type: 'lesson',
      lessonId: 'k172adgsznnze4xxdtpk1snyy18m1y86',
    });
    expect(parseDeepLink('videdoo://lesson/k172adgsznnze4xxdtpk1snyy18m1y86/')?.type).toBe(
      'lesson',
    );
  });

  it('refuses other protocols, other targets and parts that do not look right', () => {
    expect(parseDeepLink('https://example.com/?code=x')).toBeNull();
    expect(parseDeepLink('videdoo://delete-everything')).toBeNull();
    expect(parseDeepLink('videdoo://auth?code=short&state=short')).toBeNull();
    expect(parseDeepLink(`videdoo://auth?code=${code}`)).toBeNull();
    expect(parseDeepLink(`videdoo://auth?code=${code}<script>&state=${state}`)).toBeNull();
    expect(parseDeepLink('videdoo://lesson/../../etc/passwd')).toBeNull();
    expect(parseDeepLink('videdoo://lesson/')).toBeNull();
    expect(parseDeepLink('not a url')).toBeNull();
    expect(parseDeepLink('')).toBeNull();
  });
});

describe('findDeepLinkArg and signInPageUrl', () => {
  it('finds the link among command line arguments', () => {
    expect(findDeepLinkArg(['videdoo.exe', '--hidden', 'videdoo://auth?x=1'])).toBe(
      'videdoo://auth?x=1',
    );
    expect(findDeepLinkArg(['videdoo.exe', '--hidden'])).toBeNull();
  });

  it('builds the page the browser opens', () => {
    const url = new URL(signInPageUrl('https://app.example.com', 'abc', 'def'));
    expect(url.origin).toBe('https://app.example.com');
    expect(url.pathname).toBe('/desktop/sign-in');
    expect(url.searchParams.get('challenge')).toBe('abc');
    expect(url.searchParams.get('state')).toBe('def');
  });

  it('reads the tech check link and nothing else after the host', () => {
    expect(parseDeepLink('videdoo://tech-check')).toEqual({ type: 'tech-check' });
    expect(parseDeepLink('videdoo://tech-check/')).toEqual({ type: 'tech-check' });
    expect(parseDeepLink('videdoo://tech-checks')).toBeNull();
  });
});
