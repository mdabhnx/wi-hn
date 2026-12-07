import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { Appearance, Platform, useColorScheme } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import * as SystemUI from 'expo-system-ui';
import {
  DARK_COLORS,
  LIGHT_COLORS,
  type ThemeColors,
} from '@/theme/colors';
import {
  getEditorDefaults,
  getThemeMode,
  saveEditorDefaults,
  saveThemeMode,
} from '@/db/settingsRepo';
import type { FontFamilyId, ThemeMode } from '@/types/note';

interface ThemeContextValue {
  themeMode: ThemeMode;
  isDark: boolean;
  colors: ThemeColors;
  isThemeReady: boolean;
  setThemeMode: (mode: ThemeMode) => Promise<void>;
  defaultFontFamily: FontFamilyId;
  defaultFontSize: number;
  setEditorDefaults: (fontFamily: FontFamilyId, fontSize: number) => Promise<void>;
  reloadThemeFromDb: () => Promise<void>;
}

const ThemeContext = createContext<ThemeContextValue | null>(null);

export function useTheme(): ThemeContextValue {
  const ctx = use(ThemeContext);
  if (!ctx) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return ctx;
}

export function ThemeProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const systemScheme = useColorScheme();
  const [themeMode, setThemeModeState] = useState<ThemeMode>('light');
  const [defaultFontFamily, setDefaultFontFamily] =
    useState<FontFamilyId>('system');
  const [defaultFontSize, setDefaultFontSize] = useState<number>(17);
  const [isThemeReady, setIsThemeReady] = useState(false);

  const reloadThemeFromDb = useCallback(async () => {
    const [savedMode, editorDefaults] = await Promise.all([
      getThemeMode(db),
      getEditorDefaults(db),
    ]);
    setThemeModeState(savedMode);
    setDefaultFontFamily(editorDefaults.fontFamily);
    setDefaultFontSize(editorDefaults.fontSize);
  }, [db]);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const [savedMode, editorDefaults] = await Promise.all([
          getThemeMode(db),
          getEditorDefaults(db),
        ]);
        if (!active) return;
        setThemeModeState(savedMode);
        setDefaultFontFamily(editorDefaults.fontFamily);
        setDefaultFontSize(editorDefaults.fontSize);
      } finally {
        if (active) setIsThemeReady(true);
      }
    })();
    return () => {
      active = false;
    };
  }, [db]);

  const isDark = useMemo(() => {
    if (themeMode === 'system') {
      return systemScheme === 'dark';
    }
    return themeMode === 'dark';
  }, [themeMode, systemScheme]);

  const colors = useMemo(
    () => (isDark ? DARK_COLORS : LIGHT_COLORS),
    [isDark]
  );

  useEffect(() => {
    SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
    if (Platform.OS !== 'web' && typeof Appearance.setColorScheme === 'function') {
      try {
        Appearance.setColorScheme(themeMode === 'system' ? 'unspecified' : themeMode);
      } catch {
        // Ignore on unsupported runtimes
      }
    }
  }, [colors.background, themeMode]);

  const setThemeMode = useCallback(
    async (mode: ThemeMode) => {
      setThemeModeState(mode);
      await saveThemeMode(db, mode);
    },
    [db]
  );

  const setEditorDefaults = useCallback(
    async (fontFamily: FontFamilyId, fontSize: number) => {
      setDefaultFontFamily(fontFamily);
      setDefaultFontSize(fontSize);
      await saveEditorDefaults(db, fontFamily, fontSize);
    },
    [db]
  );

  const value = useMemo<ThemeContextValue>(
    () => ({
      themeMode,
      isDark,
      colors,
      isThemeReady,
      setThemeMode,
      defaultFontFamily,
      defaultFontSize,
      setEditorDefaults,
      reloadThemeFromDb,
    }),
    [
      themeMode,
      isDark,
      colors,
      isThemeReady,
      setThemeMode,
      defaultFontFamily,
      defaultFontSize,
      setEditorDefaults,
      reloadThemeFromDb,
    ]
  );

  return (
    <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>
  );
}
