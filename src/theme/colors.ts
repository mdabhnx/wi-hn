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
  background: '#F7F5F0',
  surface: '#FFFFFF',
  surfaceSecondary: '#EFECE4',
  surfaceElevated: '#FFFFFF',
  text: '#1A1917',
  textSecondary: '#57534E',
  textMuted: '#A8A29E',
  border: '#E5E1D8',
  borderSubtle: '#EFECE4',
  accent: '#C85A32',
  accentSoft: 'rgba(200, 90, 50, 0.12)',
  accentText: '#FFFFFF',
  danger: '#DC2626',
  dangerSoft: 'rgba(220, 38, 38, 0.10)',
  success: '#16A34A',
  quoteBg: '#F3EFE6',
  quoteBar: '#C85A32',
  codeBg: '#EDEAE1',
  highlightBg: 'rgba(250, 204, 21, 0.28)',
  toolbarBg: '#FFFFFF',
  shadowColor: '#1A1917',
};

export const DARK_COLORS: ThemeColors = {
  isDark: true,
  background: '#0E0F13',
  surface: '#171920',
  surfaceSecondary: '#20232D',
  surfaceElevated: '#1E212B',
  text: '#F4F3EF',
  textSecondary: '#A8A6A0',
  textMuted: '#636672',
  border: '#2A2D39',
  borderSubtle: '#1F222C',
  accent: '#E57950',
  accentSoft: 'rgba(229, 121, 80, 0.16)',
  accentText: '#FFFFFF',
  danger: '#F87171',
  dangerSoft: 'rgba(248, 113, 113, 0.14)',
  success: '#4ADE80',
  quoteBg: '#1C1F28',
  quoteBar: '#E57950',
  codeBg: '#1D202A',
  highlightBg: 'rgba(250, 204, 21, 0.20)',
  toolbarBg: '#171920',
  shadowColor: '#000000',
};

export const NOTE_COLOR_TAGS: {
  id: NoteColorTag;
  label: string;
  light: string;
  dark: string;
}[] = [
  { id: 'none', label: 'None', light: 'transparent', dark: 'transparent' },
  { id: 'amber', label: 'Amber', light: '#D97706', dark: '#FBBF24' },
  { id: 'sage', label: 'Sage', light: '#15803D', dark: '#4ADE80' },
  { id: 'sky', label: 'Sky', light: '#0284C7', dark: '#38BDF8' },
  { id: 'rose', label: 'Rose', light: '#E11D48', dark: '#FB7185' },
  { id: 'violet', label: 'Violet', light: '#7C3AED', dark: '#A78BFA' },
];

export function getTagColor(tag: NoteColorTag, isDark: boolean): string | null {
  const found = NOTE_COLOR_TAGS.find((t) => t.id === tag);
  if (!found || found.id === 'none') return null;
  return isDark ? found.dark : found.light;
}
