import { createIsomorphicFn } from '@tanstack/react-start';
import { getRequestHeader } from '@tanstack/react-start/server';
import { languageFromCookie, type Language } from '@videdoo/i18n';

/** The language chosen on this device: from the request's cookie on the server, from the page's on the client. */
export const getRequestLanguage = createIsomorphicFn()
  .server((): Language => languageFromCookie(getRequestHeader('cookie')) ?? 'en')
  .client((): Language => languageFromCookie(document.cookie) ?? 'en');
