export type Theme = 'light' | 'dark' | 'system';

export const THEME_STORAGE_KEY = 'videdoo-theme';

export function isTheme(value: unknown): value is Theme {
  return value === 'light' || value === 'dark' || value === 'system';
}

/** Whether the `dark` class should be on <html> for this choice. */
export function resolveDark(theme: Theme, systemPrefersDark: boolean): boolean {
  return theme === 'dark' || (theme === 'system' && systemPrefersDark);
}

/**
 * Inline script for the document <head>. It runs before first paint and sets the `dark`
 * class from localStorage (System when nothing is saved), so the page never flashes.
 * Keep it self-contained: it is injected as a string and must not use imports.
 */
export const themeInitScript = `(function(){try{var t=localStorage.getItem('${THEME_STORAGE_KEY}');if(t!=='light'&&t!=='dark'&&t!=='system')t='system';var d=t==='dark'||(t==='system'&&window.matchMedia('(prefers-color-scheme: dark)').matches);document.documentElement.classList.toggle('dark',d);}catch(e){}})();`;
