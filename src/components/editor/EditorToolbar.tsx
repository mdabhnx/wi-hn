import React from 'react';
import {
  Keyboard,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ThemeColors } from '@/theme/colors';
import type { BlockType, NoteBlock } from '@/types/note';

interface EditorToolbarProps {
  activeBlock: NoteBlock | null;
  colors: ThemeColors;
  onOpenTypography: () => void;
  onInsertVoiceNote: () => void;
  onInsertImage: () => void;
  onToggleStyle: (
    key: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'highlight'
  ) => void;
  onToggleBlockType: (type: BlockType) => void;
  onCycleAlign: () => void;
  onInsertDivider: () => void;
  onClearFormatting: () => void;
}

export function EditorToolbar({
  activeBlock,
  colors,
  onOpenTypography,
  onInsertVoiceNote,
  onInsertImage,
  onToggleStyle,
  onToggleBlockType,
  onCycleAlign,
  onInsertDivider,
  onClearFormatting,
}: EditorToolbarProps) {
  const tap = (fn: () => void) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    fn();
  };

  const isHeading =
    activeBlock?.type === 'h1' || activeBlock?.type === 'h2';
  const isBold =
    activeBlock?.bold !== undefined ? activeBlock.bold : isHeading;
  const isItalic = Boolean(activeBlock?.italic);
  const isUnderline = Boolean(activeBlock?.underline);
  const isStrike = Boolean(activeBlock?.strikethrough);
  const isHighlight = Boolean(activeBlock?.highlight);
  const align = activeBlock?.align ?? 'left';

  const alignIcon: keyof typeof Ionicons.glyphMap =
    align === 'center'
      ? 'reorder-three'
      : align === 'right'
        ? 'menu'
        : 'list';

  return (
    <View
      style={[
        styles.bar,
        {
          backgroundColor: colors.toolbarBg,
          borderTopColor: colors.border,
        },
      ]}
    >
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        keyboardShouldPersistTaps="always"
        contentContainerStyle={styles.scrollRow}
      >
        {/* Font & Size Sheet Trigger */}
        <Pressable
          onPress={() => tap(onOpenTypography)}
          style={[
            styles.toolBtnWide,
            {
              backgroundColor: colors.accentSoft,
              borderColor: colors.accent,
            },
          ]}
          accessibilityLabel="Fonts and size"
        >
          <Text style={[styles.aaText, { color: colors.accent }]}>Aa</Text>
        </Pressable>

        {/* Insert Voice Note */}
        <Pressable
          onPress={() => tap(onInsertVoiceNote)}
          style={[
            styles.toolBtnWide,
            styles.voiceBtn,
            {
              backgroundColor: colors.quoteBg,
              borderColor: colors.quoteBar,
            },
          ]}
          accessibilityLabel="Insert voice note"
        >
          <Ionicons name="mic-outline" size={16} color={colors.accent} />
          <Text style={[styles.voiceBtnText, { color: colors.accent }]}>
            Voice
          </Text>
        </Pressable>

        {/* Insert Image */}
        <Pressable
          onPress={() => tap(onInsertImage)}
          style={[
            styles.toolBtnWide,
            styles.voiceBtn,
            {
              backgroundColor: colors.quoteBg,
              borderColor: colors.quoteBar,
            },
          ]}
          accessibilityLabel="Add or take photo"
        >
          <Ionicons name="image-outline" size={16} color={colors.accent} />
          <Text style={[styles.voiceBtnText, { color: colors.accent }]}>
            Photo
          </Text>
        </Pressable>

        <View style={[styles.sep, { backgroundColor: colors.border }]} />

        {/* Inline Typography Styles */}
        <ToolButton
          label="B"
          active={isBold}
          colors={colors}
          boldLabel
          onPress={() => tap(() => onToggleStyle('bold'))}
        />
        <ToolButton
          label="I"
          active={isItalic}
          colors={colors}
          italicLabel
          onPress={() => tap(() => onToggleStyle('italic'))}
        />
        <ToolButton
          label="U"
          active={isUnderline}
          colors={colors}
          underlineLabel
          onPress={() => tap(() => onToggleStyle('underline'))}
        />
        <ToolButton
          label="S"
          active={isStrike}
          colors={colors}
          strikeLabel
          onPress={() => tap(() => onToggleStyle('strikethrough'))}
        />
        <ToolButton
          icon="color-wand-outline"
          active={isHighlight}
          colors={colors}
          onPress={() => tap(() => onToggleStyle('highlight'))}
          accessibilityLabel="Highlight"
        />

        <View style={[styles.sep, { backgroundColor: colors.border }]} />

        {/* Block Types */}
        <ToolButton
          label="”"
          active={activeBlock?.type === 'quote'}
          colors={colors}
          boldLabel
          onPress={() => tap(() => onToggleBlockType('quote'))}
          accessibilityLabel="Quote block"
        />
        <ToolButton
          label="H1"
          active={activeBlock?.type === 'h1'}
          colors={colors}
          smallText
          onPress={() => tap(() => onToggleBlockType('h1'))}
        />
        <ToolButton
          label="H2"
          active={activeBlock?.type === 'h2'}
          colors={colors}
          smallText
          onPress={() => tap(() => onToggleBlockType('h2'))}
        />
        <ToolButton
          icon="list-outline"
          active={activeBlock?.type === 'bullet'}
          colors={colors}
          onPress={() => tap(() => onToggleBlockType('bullet'))}
          accessibilityLabel="Bullet list"
        />
        <ToolButton
          label="1."
          active={activeBlock?.type === 'numbered'}
          colors={colors}
          smallText
          onPress={() => tap(() => onToggleBlockType('numbered'))}
          accessibilityLabel="Numbered list"
        />
        <ToolButton
          icon="checkbox-outline"
          active={activeBlock?.type === 'checklist'}
          colors={colors}
          onPress={() => tap(() => onToggleBlockType('checklist'))}
          accessibilityLabel="Checklist"
        />
        <ToolButton
          icon="code-slash-outline"
          active={activeBlock?.type === 'code'}
          colors={colors}
          onPress={() => tap(() => onToggleBlockType('code'))}
          accessibilityLabel="Code block"
        />

        <View style={[styles.sep, { backgroundColor: colors.border }]} />

        {/* Align, Divider, Clear */}
        <ToolButton
          icon={alignIcon}
          active={align !== 'left'}
          colors={colors}
          onPress={() => tap(onCycleAlign)}
          accessibilityLabel="Cycle text alignment"
        />
        <ToolButton
          icon="remove-outline"
          active={false}
          colors={colors}
          onPress={() => tap(onInsertDivider)}
          accessibilityLabel="Insert divider"
        />
        <ToolButton
          icon="refresh-outline"
          active={false}
          colors={colors}
          onPress={() => tap(onClearFormatting)}
          accessibilityLabel="Reset block formatting"
        />
      </ScrollView>

      {Platform.OS !== 'web' ? (
        <Pressable
          onPress={() => Keyboard.dismiss()}
          style={[
            styles.dismissBtn,
            { borderLeftColor: colors.border },
          ]}
          accessibilityLabel="Hide keyboard"
        >
          <Ionicons
            name="chevron-down"
            size={18}
            color={colors.textSecondary}
          />
        </Pressable>
      ) : null}
    </View>
  );
}

function ToolButton({
  label,
  icon,
  active,
  colors,
  boldLabel,
  italicLabel,
  underlineLabel,
  strikeLabel,
  smallText,
  onPress,
  accessibilityLabel,
}: {
  label?: string;
  icon?: keyof typeof Ionicons.glyphMap;
  active: boolean;
  colors: ThemeColors;
  boldLabel?: boolean;
  italicLabel?: boolean;
  underlineLabel?: boolean;
  strikeLabel?: boolean;
  smallText?: boolean;
  onPress: () => void;
  accessibilityLabel?: string;
}) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={accessibilityLabel ?? label}
      style={[
        styles.toolBtn,
        {
          backgroundColor: active ? colors.accentSoft : 'transparent',
          borderColor: active ? colors.accent : 'transparent',
        },
      ]}
    >
      {icon ? (
        <Ionicons
          name={icon}
          size={18}
          color={active ? colors.accent : colors.text}
        />
      ) : (
        <Text
          style={[
            styles.toolText,
            {
              color: active ? colors.accent : colors.text,
              fontSize: smallText ? 13 : 16,
              fontWeight: boldLabel || smallText ? '800' : '600',
              fontStyle: italicLabel ? 'italic' : 'normal',
              textDecorationLine: underlineLabel
                ? 'underline'
                : strikeLabel
                  ? 'line-through'
                  : 'none',
            },
          ]}
        >
          {label}
        </Text>
      )}
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    borderTopWidth: 1,
    height: 50,
  },
  scrollRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 4,
  },
  toolBtnWide: {
    height: 34,
    paddingHorizontal: 11,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  voiceBtn: {
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 10,
  },
  voiceBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },
  aaText: {
    fontSize: 15,
    fontWeight: '800',
  },
  toolBtn: {
    minWidth: 36,
    height: 34,
    paddingHorizontal: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toolText: {
    textAlign: 'center',
  },
  sep: {
    width: 1,
    height: 22,
    marginHorizontal: 4,
  },
  dismissBtn: {
    width: 42,
    height: '100%',
    borderLeftWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
