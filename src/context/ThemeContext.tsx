import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { Theme, type ThemeMode } from '@astryxdesign/core/theme';
import { LayerProvider } from '@astryxdesign/core/Layer';
import { movbeeTheme } from '../themes/movbee';
import '../themes/movbee.css';
import { themes as registryThemes, defaultThemeSlug } from '../astryx-themes';

export type MovbeeColorMode = ThemeMode; // 'light' | 'dark' | 'system'
export type MovbeeThemeFamily = 'movbee' | 'neutral';

const THEME_MODE_STORAGE_KEY = 'movbee_theme_mode_v1';
const THEME_FAMILY_STORAGE_KEY = 'movbee_theme_family_v1';

interface ThemeContextValue {
  mode: MovbeeColorMode;
  resolvedMode: 'light' | 'dark';
  themeFamily: MovbeeThemeFamily;
  setMode: (next: MovbeeColorMode) => void;
  toggleMode: () => void;
  setThemeFamily: (family: MovbeeThemeFamily) => void;
}

const MovbeeThemeContext = createContext<ThemeContextValue | null>(null);

function readInitialMode(): MovbeeColorMode {
  if (typeof window === 'undefined') return 'dark';
  try {
    const stored = window.localStorage.getItem(THEME_MODE_STORAGE_KEY);
    if (stored === 'light' || stored === 'dark' || stored === 'system') {
      return stored;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'system';
}

function readInitialFamily(): MovbeeThemeFamily {
  if (typeof window === 'undefined') return 'movbee';
  try {
    const stored = window.localStorage.getItem(THEME_FAMILY_STORAGE_KEY);
    if (stored === 'movbee' || stored === 'neutral') {
      return stored;
    }
  } catch {
    // Ignore storage read errors
  }
  return 'movbee';
}

function resolveEffectiveMode(mode: MovbeeColorMode, systemIsLight: boolean): 'light' | 'dark' {
  if (mode === 'system') {
    return systemIsLight ? 'light' : 'dark';
  }
  return mode;
}

export const ThemeModeProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [mode, setModeState] = useState<MovbeeColorMode>(() => readInitialMode());
  const [themeFamily, setThemeFamilyState] = useState<MovbeeThemeFamily>(() => readInitialFamily());
  const [systemIsLight, setSystemIsLight] = useState<boolean>(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return false;
    return window.matchMedia('(prefers-color-scheme: light)').matches;
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: light)');
    const onChange = (event: MediaQueryListEvent) => setSystemIsLight(event.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);

  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === THEME_MODE_STORAGE_KEY) {
        const next = event.newValue;
        if (next === 'light' || next === 'dark' || next === 'system') {
          setModeState(next);
        }
      } else if (event.key === THEME_FAMILY_STORAGE_KEY) {
        const next = event.newValue;
        if (next === 'movbee' || next === 'neutral') {
          setThemeFamilyState(next);
        }
      }
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, []);

  const resolvedMode = resolveEffectiveMode(mode, systemIsLight);

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.setAttribute('data-theme', resolvedMode);
    root.style.colorScheme = resolvedMode;

    const metaScheme = document.querySelector('meta[name="color-scheme"]');
    if (metaScheme) {
      metaScheme.setAttribute('content', mode === 'system' ? 'light dark' : resolvedMode);
    }
    const metaThemeColor = document.querySelector('meta[name="theme-color"]');
    if (metaThemeColor) {
      metaThemeColor.setAttribute('content', resolvedMode === 'light' ? '#f7f8fa' : '#0a0b0e');
    }
  }, [mode, resolvedMode]);

  const setMode = useCallback((next: MovbeeColorMode) => {
    setModeState(next);
    try {
      window.localStorage.setItem(THEME_MODE_STORAGE_KEY, next);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const toggleMode = useCallback(() => {
    setMode(resolvedMode === 'dark' ? 'light' : 'dark');
  }, [resolvedMode, setMode]);

  const setThemeFamily = useCallback((family: MovbeeThemeFamily) => {
    setThemeFamilyState(family);
    try {
      window.localStorage.setItem(THEME_FAMILY_STORAGE_KEY, family);
    } catch {
      // Ignore storage write errors
    }
  }, []);

  const activeTheme =
    themeFamily === 'neutral' ? registryThemes[defaultThemeSlug] : movbeeTheme;

  const value = useMemo<ThemeContextValue>(
    () => ({
      mode,
      resolvedMode,
      themeFamily,
      setMode,
      toggleMode,
      setThemeFamily,
    }),
    [mode, resolvedMode, themeFamily, setMode, toggleMode, setThemeFamily]
  );

  return (
    <MovbeeThemeContext.Provider value={value}>
      <Theme theme={activeTheme} mode={mode}>
        <LayerProvider toast={{ position: 'bottomEnd', maxVisible: 4 }}>
          {children}
        </LayerProvider>
      </Theme>
    </MovbeeThemeContext.Provider>
  );
};

export function useMovbeeTheme(): ThemeContextValue {
  const ctx = useContext(MovbeeThemeContext);
  if (!ctx) {
    throw new Error('useMovbeeTheme must be used inside ThemeModeProvider');
  }
  return ctx;
}
