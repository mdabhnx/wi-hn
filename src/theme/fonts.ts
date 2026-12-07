import type { TextStyle } from 'react-native';
import type { FontFamilyId } from '@/types/note';

export interface FontOption {
  id: FontFamilyId;
  label: string;
  description: string;
  previewFamily: string | undefined;
}

export const FONT_OPTIONS: FontOption[] = [
  {
    id: 'system',
    label: 'Default',
    description: 'Clean native system typeface',
    previewFamily: undefined,
  },
  {
    id: 'inter',
    label: 'Inter',
    description: 'Crisp modern geometric sans',
    previewFamily: 'Inter_400Regular',
  },
  {
    id: 'lora',
    label: 'Lora',
    description: 'Warm editorial book serif',
    previewFamily: 'Lora_400Regular',
  },
  {
    id: 'mono',
    label: 'Mono',
    description: 'JetBrains technical monospace',
    previewFamily: 'JetBrainsMono_400Regular',
  },
  {
    id: 'caveat',
    label: 'Hand',
    description: 'Expressive handwritten script',
    previewFamily: 'Caveat_400Regular',
  },
  {
    id: 'lexend-deca',
    label: 'Lexend Deca',
    description: 'Readable geometric sans for effortless scanning',
    previewFamily: 'LexendDeca_400Regular',
  },
  {
    id: 'livvic',
    label: 'Livvic',
    description: 'Friendly rounded humanist sans',
    previewFamily: 'Livvic_400Regular',
  },
];

export const VALID_FONT_IDS: readonly FontFamilyId[] = FONT_OPTIONS.map(
  (font) => font.id
);

export function normalizeFontFamily(
  value: string | null | undefined
): FontFamilyId {
  return VALID_FONT_IDS.includes(value as FontFamilyId)
    ? (value as FontFamilyId)
    : 'system';
}

export const FONT_SIZE_PRESETS = [
  { label: 'S', value: 14 },
  { label: 'M', value: 17 },
  { label: 'L', value: 20 },
  { label: 'XL', value: 24 },
];

export const MIN_FONT_SIZE = 12;
export const MAX_FONT_SIZE = 32;

export function resolveFontStyle(
  fontId: FontFamilyId,
  bold: boolean,
  italic: boolean
): Pick<TextStyle, 'fontFamily' | 'fontWeight' | 'fontStyle'> {
  switch (fontId) {
    case 'inter':
      return {
        fontFamily:
          bold && italic
            ? 'Inter_700Bold_Italic'
            : bold
              ? 'Inter_700Bold'
              : italic
                ? 'Inter_400Regular_Italic'
                : 'Inter_400Regular',
      };
    case 'lora':
      return {
        fontFamily:
          bold && italic
            ? 'Lora_700Bold_Italic'
            : bold
              ? 'Lora_700Bold'
              : italic
                ? 'Lora_400Regular_Italic'
                : 'Lora_400Regular',
      };
    case 'mono':
      return {
        fontFamily:
          bold && italic
            ? 'JetBrainsMono_700Bold_Italic'
            : bold
              ? 'JetBrainsMono_700Bold'
              : italic
                ? 'JetBrainsMono_400Regular_Italic'
                : 'JetBrainsMono_400Regular',
      };
    case 'caveat':
      return {
        fontFamily: bold ? 'Caveat_700Bold' : 'Caveat_400Regular',
        ...(italic ? { fontStyle: 'italic' as const } : {}),
      };
    case 'lexend-deca':
      return {
        fontFamily: bold ? 'LexendDeca_700Bold' : 'LexendDeca_400Regular',
        ...(italic ? { fontStyle: 'italic' as const } : {}),
      };
    case 'livvic':
      return {
        fontFamily:
          bold && italic
            ? 'Livvic_700Bold_Italic'
            : bold
              ? 'Livvic_700Bold'
              : italic
                ? 'Livvic_400Regular_Italic'
                : 'Livvic_400Regular',
      };
    case 'system':
    default:
      return {
        fontFamily: undefined,
        fontWeight: bold ? '700' : '400',
        fontStyle: italic ? 'italic' : 'normal',
      };
  }
}

export function getFontLabel(fontId: FontFamilyId): string {
  return FONT_OPTIONS.find((f) => f.id === fontId)?.label ?? 'Default';
}
