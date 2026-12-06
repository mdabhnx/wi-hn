import React, { type ComponentRef } from 'react';
import {
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ImageBlock } from '@/components/editor/ImageBlock';
import { VoiceNoteBlock } from '@/components/editor/VoiceNoteBlock';
import type { ThemeColors } from '@/theme/colors';
import { resolveFontStyle } from '@/theme/fonts';
import type { FontFamilyId, NoteBlock } from '@/types/note';

interface RichBlockRowProps {
  block: NoteBlock;
  index: number;
  numberedIndex: number;
  noteFontFamily: FontFamilyId;
  noteFontSize: number;
  colors: ThemeColors;
  isActive: boolean;
  registerRef: (id: string, ref: ComponentRef<typeof TextInput> | null) => void;
  onFocus: (id: string) => void;
  onChangeText: (id: string, text: string) => void;
  onKeyPress: (
    id: string,
    e: Parameters<NonNullable<TextInputProps['onKeyPress']>>[0]
  ) => void;
  onToggleCheck: (id: string) => void;
  onDeleteDivider: (id: string) => void;
  onSaveAudio: (
    id: string,
    uri: string,
    durationMs: number,
    waveform: number[]
  ) => void;
  onUpdateAudioLabel: (id: string, label: string) => void;
  onDeleteAudio: (id: string) => void;
  onUpdateImageCaption: (id: string, caption: string) => void;
  onDeleteImage: (id: string) => void;
}

export function RichBlockRow({
  block,
  index,
  numberedIndex,
  noteFontFamily,
  noteFontSize,
  colors,
  isActive,
  registerRef,
  onFocus,
  onChangeText,
  onKeyPress,
  onToggleCheck,
  onDeleteDivider,
  onSaveAudio,
  onUpdateAudioLabel,
  onDeleteAudio,
  onUpdateImageCaption,
  onDeleteImage,
}: RichBlockRowProps) {
  if (block.type === 'audio') {
    return (
      <VoiceNoteBlock
        block={block}
        colors={colors}
        onFocus={onFocus}
        onSaveAudio={onSaveAudio}
        onUpdateLabel={onUpdateAudioLabel}
        onDelete={onDeleteAudio}
      />
    );
  }

  if (block.type === 'image') {
    return (
      <ImageBlock
        block={block}
        colors={colors}
        onFocus={onFocus}
        onUpdateCaption={onUpdateImageCaption}
        onDelete={onDeleteImage}
      />
    );
  }

  if (block.type === 'divider') {
    return (
      <Pressable
        onPress={() => onFocus(block.id)}
        style={styles.dividerWrap}
      >
        <View style={[styles.dividerLine, { backgroundColor: colors.border }]} />
        {isActive ? (
          <Pressable
            onPress={() => onDeleteDivider(block.id)}
            style={[
              styles.dividerDeleteChip,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
            hitSlop={8}
          >
            <Ionicons name="close" size={13} color={colors.textSecondary} />
          </Pressable>
        ) : null}
      </Pressable>
    );
  }

  const effectiveFontId: FontFamilyId =
    block.type === 'code'
      ? 'mono'
      : (block.fontFamily ?? noteFontFamily);

  const baseSize = block.fontSize ?? noteFontSize;
  const computedSize =
    block.type === 'h1'
      ? Math.round(baseSize * 1.45)
      : block.type === 'h2'
        ? Math.round(baseSize * 1.22)
        : block.type === 'code'
          ? Math.max(12, Math.round(baseSize * 0.88))
          : baseSize;

  const isHeading = block.type === 'h1' || block.type === 'h2';
  const effectiveBold = block.bold !== undefined ? block.bold : isHeading;
  const effectiveItalic = Boolean(block.italic);

  const fontStyle = resolveFontStyle(
    effectiveFontId,
    effectiveBold,
    effectiveItalic
  );

  const decorations: ('underline' | 'line-through')[] = [];
  if (block.underline) decorations.push('underline');
  if (block.strikethrough || (block.type === 'checklist' && block.checked)) {
    decorations.push('line-through');
  }
  const textDecorationLine: TextStyle['textDecorationLine'] =
    decorations.length === 2
      ? 'underline line-through'
      : decorations.length === 1
        ? decorations[0]
        : 'none';

  const isChecked = block.type === 'checklist' && Boolean(block.checked);
  const textColor = isChecked ? colors.textMuted : colors.text;

  const lineHeight = Math.round(computedSize * 1.45);

  const placeholderText =
    block.type === 'h1'
      ? 'Heading 1'
      : block.type === 'h2'
        ? 'Heading 2'
        : block.type === 'quote'
          ? 'Quote...'
          : block.type === 'code'
            ? 'Write code...'
            : block.type === 'checklist'
              ? 'To-do item'
              : block.type === 'bullet' || block.type === 'numbered'
                ? 'List item'
                : index === 0
                  ? 'Start writing...'
                  : '';

  const renderPrefix = () => {
    if (block.type === 'bullet') {
      return (
        <View style={[styles.prefixBox, { height: lineHeight }]}>
          <Text style={[styles.bulletDot, { color: colors.accent }]}>•</Text>
        </View>
      );
    }
    if (block.type === 'numbered') {
      return (
        <View style={[styles.prefixBox, { height: lineHeight }]}>
          <Text
            style={[
              styles.numberLabel,
              { color: colors.accent, fontSize: Math.max(13, computedSize - 1) },
            ]}
          >
            {numberedIndex}.
          </Text>
        </View>
      );
    }
    if (block.type === 'checklist') {
      return (
        <Pressable
          onPress={() => {
            if (Platform.OS !== 'web') {
              Haptics.selectionAsync().catch(() => {});
            }
            onToggleCheck(block.id);
          }}
          hitSlop={8}
          style={[styles.prefixBox, { height: lineHeight }]}
          accessibilityRole="checkbox"
          accessibilityState={{ checked: isChecked }}
        >
          <Ionicons
            name={isChecked ? 'checkbox' : 'square-outline'}
            size={20}
            color={isChecked ? colors.accent : colors.textMuted}
          />
        </Pressable>
      );
    }
    return null;
  };

  const containerStyle = [
    styles.blockRow,
    block.type === 'quote' && {
      backgroundColor: colors.quoteBg,
      borderLeftWidth: 3.5,
      borderLeftColor: colors.quoteBar,
      borderRadius: 10,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginVertical: 4,
    },
    block.type === 'code' && {
      backgroundColor: colors.codeBg,
      borderColor: colors.border,
      borderWidth: 1,
      borderRadius: 12,
      paddingHorizontal: 14,
      paddingVertical: 10,
      marginVertical: 4,
    },
    block.highlight &&
      block.type !== 'quote' &&
      block.type !== 'code' && {
        backgroundColor: colors.highlightBg,
        borderRadius: 8,
        paddingHorizontal: 8,
        paddingVertical: 3,
      },
  ];

  return (
    <View style={containerStyle}>
      {renderPrefix()}
      <TextInput
        ref={(ref) => registerRef(block.id, ref)}
        value={block.text}
        onFocus={() => onFocus(block.id)}
        onChangeText={(txt) => onChangeText(block.id, txt)}
        onKeyPress={(e) => onKeyPress(block.id, e)}
        multiline
        scrollEnabled={false}
        textAlignVertical="top"
        placeholder={placeholderText}
        placeholderTextColor={colors.textMuted}
        style={[
          styles.input,
          fontStyle,
          {
            color: textColor,
            fontSize: computedSize,
            lineHeight,
            textAlign: block.align ?? 'left',
            textDecorationLine,
          },
          Platform.OS === 'web' && ({ outlineWidth: 0 } as unknown as TextStyle),
        ]}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  blockRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    marginVertical: 2,
    gap: 8,
  },
  prefixBox: {
    justifyContent: 'center',
    alignItems: 'center',
    minWidth: 22,
  },
  bulletDot: {
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 22,
  },
  numberLabel: {
    fontWeight: '700',
  },
  input: {
    flex: 1,
    paddingVertical: 2,
    paddingHorizontal: 0,
    margin: 0,
  },
  dividerWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 14,
    gap: 8,
  },
  dividerLine: {
    flex: 1,
    height: 1.5,
    borderRadius: 1,
  },
  dividerDeleteChip: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
