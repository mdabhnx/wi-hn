import type { NoteColorTag } from '@/types/note';

export interface ThemeColors {
  isDark: boolean;
  background: string;
  surface: string;
  surfaceSecondary: string;
  surfaceElevated: string;
  text: string;
  textSecondary: string;
  textMuted: string;
  border: string;
  borderSubtle: string;
  accent: string;
  accentSoft: string;
  accentText: string;
  danger: string;
  dangerSoft: string;
  success: string;
  quoteBg: string;
  quoteBar: string;
  codeBg: string;
  highlightBg: string;
  toolbarBg: string;
  shadowColor: string;
}

export const LIGHT_COLORS: ThemeColors = {
  isDark: false,
  background: '#F2F8F6',
  surface: '#FFFFFF',
  surfaceSecondary: '#E5F0EC',
  surfaceElevated: '#FFFFFF',
  text: '#0F221E',
  textSecondary: '#46635C',
  textMuted: '#7E9992',
  border: '#CFE1DB',
  borderSubtle: '#E3EFEA',
  accent: '#0D9488',
  accentSoft: 'rgba(13, 148, 136, 0.12)',
  accentText: '#FFFFFF',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  success: '#10B981',
  quoteBg: '#E7F5F0',
  quoteBar: '#10B981',
  codeBg: '#E5F0EC',
  highlightBg: 'rgba(16, 185, 129, 0.22)',
  toolbarBg: '#FFFFFF',
  shadowColor: '#0D2620',
};

export const DARK_COLORS: ThemeColors = {
  isDark: true,
  background: '#0A1311',
  surface: '#111E1B',
  surfaceSecondary: '#182A26',
  surfaceElevated: '#152521',
  text: '#ECF7F4',
  textSecondary: '#94B8AE',
  textMuted: '#587870',
  border: '#223934',
  borderSubtle: '#192A26',
  accent: '#14B8A6',
  accentSoft: 'rgba(20, 184, 166, 0.18)',
  accentText: '#042622',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.14)',
  success: '#34D399',
  quoteBg: '#142622',
  quoteBar: '#34D399',
  codeBg: '#162824',
  highlightBg: 'rgba(52, 211, 153, 0.22)',
  toolbarBg: '#111E1B',
  shadowColor: '#000000',
};

export const NOTE_COLOR_TAGS: {
  id: NoteColorTag;
  label: string;
  light: string;
  dark: string;
}[] = [
  { id: 'none', label: 'None', light: 'transparent', dark: 'transparent' },
  { id: 'teal', label: 'Teal', light: '#0D9488', dark: '#2DD4BF' },
  { id: 'green', label: 'Green', light: '#16A34A', dark: '#4ADE80' },
  { id: 'mint', label: 'Mint', light: '#059669', dark: '#34D399' },
  { id: 'sky', label: 'Ocean', light: '#0284C7', dark: '#38BDF8' },
  { id: 'violet', label: 'Violet', light: '#7C3AED', dark: '#A78BFA' },
];

export function getTagColor(tag: NoteColorTag, isDark: boolean): string | null {
  const found = NOTE_COLOR_TAGS.find((t) => t.id === tag);
  if (!found || found.id === 'none') return null;
  return isDark ? found.dark : found.light;
}
