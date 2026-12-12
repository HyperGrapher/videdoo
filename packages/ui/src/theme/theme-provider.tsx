import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useSyncExternalStore,
} from 'react';
import { THEME_STORAGE_KEY, isTheme, resolveDark, type Theme } from './theme';

interface ThemeContextValue {
  theme: Theme;
  /** The user picked a theme: applies it and calls `onChange`. */
  setTheme: (theme: Theme) => void;
  /** Applies a theme without calling `onChange`, e.g. one loaded from the account. */
  applyTheme: (theme: Theme) => void;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

const listeners = new Set<() => void>();
// Used when localStorage is blocked, so the choice still lasts for this page view.
let memoryTheme: Theme | null = null;

function readStoredTheme(): Theme {
  try {
    const stored = localStorage.getItem(THEME_STORAGE_KEY);
    if (isTheme(stored)) return stored;
  } catch {
    // fall through to the in-memory value
  }
  return memoryTheme ?? 'system';
}

function subscribe(listener: () => void) {
  listeners.add(listener);
  window.addEventListener('storage', listener);
  return () => {
    listeners.delete(listener);
    window.removeEventListener('storage', listener);
  };
}

/**
 * Light, Dark or System (default), switched with a `dark` class on <html>.
 * The choice is kept in localStorage for now; saving it on the user comes with M1 (decision U1).
 * The first paint is handled by `themeInitScript`, so this only keeps the class in step afterwards.
 * The server render and hydration use 'system', then the saved choice is read.
 */
export function ThemeProvider({
  children,
  onChange,
}: {
  children: React.ReactNode;
  /** Called after the user picks a theme (not for changes made with `applyTheme`), e.g. to save it on the account. */
  onChange?: (theme: Theme) => void;
}) {
  const theme = useSyncExternalStore(subscribe, readStoredTheme, () => 'system' as Theme);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const apply = () => {
      document.documentElement.classList.toggle('dark', resolveDark(theme, media.matches));
    };
    apply();
    if (theme !== 'system') return;
    media.addEventListener('change', apply);
    return () => media.removeEventListener('change', apply);
  }, [theme]);

  const applyTheme = useCallback((next: Theme) => {
    memoryTheme = next;
    try {
      localStorage.setItem(THEME_STORAGE_KEY, next);
    } catch {
      // Storage can be blocked; memoryTheme keeps the choice for this page view.
    }
    listeners.forEach((listener) => listener());
  }, []);

  const setTheme = useCallback(
    (next: Theme) => {
      applyTheme(next);
      onChange?.(next);
    },
    [applyTheme, onChange],
  );

  const value = useMemo(() => ({ theme, setTheme, applyTheme }), [theme, setTheme, applyTheme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  const ctx = useContext(ThemeContext);
  if (!ctx) throw new Error('useTheme must be used inside <ThemeProvider>');
  return ctx;
}
