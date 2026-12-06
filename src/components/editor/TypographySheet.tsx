import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { NOTE_COLOR_TAGS, type ThemeColors } from '@/theme/colors';
import {
  FONT_OPTIONS,
  FONT_SIZE_PRESETS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
} from '@/theme/fonts';
import type { FontFamilyId, NoteBlock, NoteColorTag } from '@/types/note';

interface TypographySheetProps {
  visible: boolean;
  onClose: () => void;
  colors: ThemeColors;
  noteFontFamily: FontFamilyId;
  noteFontSize: number;
  noteColorTag: NoteColorTag;
  activeBlock: NoteBlock | null;
  onChangeNoteFont: (font: FontFamilyId) => void;
  onChangeNoteSize: (size: number) => void;
  onChangeBlockFont: (font: FontFamilyId) => void;
  onChangeBlockSize: (size: number) => void;
  onChangeColorTag: (tag: NoteColorTag) => void;
}

export function TypographySheet({
  visible,
  onClose,
  colors,
  noteFontFamily,
  noteFontSize,
  noteColorTag,
  activeBlock,
  onChangeNoteFont,
  onChangeNoteSize,
  onChangeBlockFont,
  onChangeBlockSize,
  onChangeColorTag,
}: TypographySheetProps) {
  const [scope, setScope] = useState<'note' | 'block'>('note');

  const canTargetBlock = Boolean(
    activeBlock &&
      activeBlock.type !== 'divider' &&
      activeBlock.type !== 'audio' &&
      activeBlock.type !== 'image'
  );
  const effectiveScope = canTargetBlock ? scope : 'note';

  const currentFont: FontFamilyId =
    effectiveScope === 'block' && activeBlock
      ? (activeBlock.fontFamily ?? noteFontFamily)
      : noteFontFamily;

  const currentSize: number =
    effectiveScope === 'block' && activeBlock
      ? (activeBlock.fontSize ?? noteFontSize)
      : noteFontSize;

  const tap = (fn: () => void) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    fn();
  };

  const handlePickFont = (fontId: FontFamilyId) => {
    tap(() => {
      if (effectiveScope === 'block') {
        onChangeBlockFont(fontId);
      } else {
        onChangeNoteFont(fontId);
      }
    });
  };

  const handlePickSize = (size: number) => {
    const clamped = Math.min(MAX_FONT_SIZE, Math.max(MIN_FONT_SIZE, size));
    tap(() => {
      if (effectiveScope === 'block') {
        onChangeBlockSize(clamped);
      } else {
        onChangeNoteSize(clamped);
      }
    });
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.sheetHeader}>
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              Typography & Style
            </Text>
            <Pressable
              onPress={onClose}
              style={[
                styles.doneBtn,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.doneText, { color: colors.accent }]}>
                Done
              </Text>
            </Pressable>
          </View>

          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={styles.scrollBody}
          >
            {/* Scope Toggle */}
            <View
              style={[
                styles.scopeTrack,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <Pressable
                onPress={() => tap(() => setScope('note'))}
                style={[
                  styles.scopeTab,
                  effectiveScope === 'note' && {
                    backgroundColor: colors.surface,
                  },
                ]}
              >
                <Text
                  style={[
                    styles.scopeText,
                    {
                      color:
                        effectiveScope === 'note'
                          ? colors.text
                          : colors.textSecondary,
                    },
                  ]}
                >
                  Entire Note
                </Text>
              </Pressable>

              <Pressable
                disabled={!canTargetBlock}
                onPress={() => tap(() => setScope('block'))}
                style={[
                  styles.scopeTab,
                  effectiveScope === 'block' && {
                    backgroundColor: colors.surface,
                  },
                  !canTargetBlock && { opacity: 0.4 },
                ]}
              >
                <Text
                  style={[
                    styles.scopeText,
                    {
                      color:
                        effectiveScope === 'block'
                          ? colors.text
                          : colors.textSecondary,
                    },
                  ]}
                >
                  Current Block
                </Text>
              </Pressable>
            </View>

            {/* Font Family */}
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              FONT FAMILY
            </Text>
            <View style={styles.fontList}>
              {FONT_OPTIONS.map((font) => {
                const selected = currentFont === font.id;
                return (
                  <Pressable
                    key={font.id}
                    onPress={() => handlePickFont(font.id)}
                    style={[
                      styles.fontRow,
                      {
                        backgroundColor: selected
                          ? colors.accentSoft
                          : colors.surfaceSecondary,
                        borderColor: selected ? colors.accent : colors.border,
                      },
                    ]}
                  >
                    <View>
                      <Text
                        style={[
                          styles.fontName,
                          font.previewFamily
                            ? { fontFamily: font.previewFamily }
                            : undefined,
                          { color: selected ? colors.accent : colors.text },
                        ]}
                      >
                        {font.label} — The quick brown fox
                      </Text>
                      <Text
                        style={[
                          styles.fontDesc,
                          { color: colors.textSecondary },
                        ]}
                      >
                        {font.description}
                      </Text>
                    </View>
                    {selected ? (
                      <Ionicons
                        name="checkmark-circle"
                        size={20}
                        color={colors.accent}
                      />
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {/* Font Size */}
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              FONT SIZE
            </Text>
            <View
              style={[
                styles.sizeCard,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                },
              ]}
            >
              <View style={styles.presetRow}>
                {FONT_SIZE_PRESETS.map((preset) => {
                  const selected = currentSize === preset.value;
                  return (
                    <Pressable
                      key={preset.label}
                      onPress={() => handlePickSize(preset.value)}
                      style={[
                        styles.presetPill,
                        {
                          backgroundColor: selected
                            ? colors.accent
                            : colors.surface,
                          borderColor: selected ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.presetText,
                          {
                            color: selected ? colors.accentText : colors.text,
                          },
                        ]}
                      >
                        {preset.label} ({preset.value})
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.stepperRow}>
                <Pressable
                  onPress={() => handlePickSize(currentSize - 1)}
                  style={[
                    styles.stepperBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons name="remove" size={20} color={colors.text} />
                </Pressable>
                <Text style={[styles.sizeReadout, { color: colors.text }]}>
                  {currentSize} pt
                </Text>
                <Pressable
                  onPress={() => handlePickSize(currentSize + 1)}
                  style={[
                    styles.stepperBtn,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons name="add" size={20} color={colors.text} />
                </Pressable>
              </View>
            </View>

            {/* Color Tag */}
            <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
              NOTE COLOR TAG
            </Text>
            <View style={styles.tagRow}>
              {NOTE_COLOR_TAGS.map((tag) => {
                const selected = noteColorTag === tag.id;
                const dotColor = colors.isDark ? tag.dark : tag.light;
                return (
                  <Pressable
                    key={tag.id}
                    onPress={() => tap(() => onChangeColorTag(tag.id))}
                    style={[
                      styles.tagBtn,
                      {
                        borderColor: selected ? colors.accent : colors.border,
                        backgroundColor: colors.surfaceSecondary,
                      },
                    ]}
                  >
                    {tag.id === 'none' ? (
                      <Ionicons
                        name="ban-outline"
                        size={16}
                        color={colors.textMuted}
                      />
                    ) : (
                      <View
                        style={[styles.tagDot, { backgroundColor: dotColor }]}
                      />
                    )}
                    <Text style={[styles.tagLabel, { color: colors.text }]}>
                      {tag.label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>
          </ScrollView>
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    maxHeight: '82%',
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 28,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  doneBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 10,
  },
  doneText: {
    fontSize: 14,
    fontWeight: '700',
  },
  scrollBody: {
    paddingBottom: 16,
  },
  scopeTrack: {
    flexDirection: 'row',
    padding: 4,
    borderRadius: 12,
    borderWidth: 1,
    marginBottom: 16,
  },
  scopeTab: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 9,
    alignItems: 'center',
  },
  scopeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  sectionLabel: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 6,
  },
  fontList: {
    gap: 8,
    marginBottom: 14,
  },
  fontRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 11,
    borderRadius: 14,
    borderWidth: 1,
  },
  fontName: {
    fontSize: 16,
  },
  fontDesc: {
    fontSize: 12,
    marginTop: 2,
  },
  sizeCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 12,
    marginBottom: 14,
  },
  presetRow: {
    flexDirection: 'row',
    gap: 8,
  },
  presetPill: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
  },
  presetText: {
    fontSize: 12,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 18,
  },
  stepperBtn: {
    width: 40,
    height: 36,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sizeReadout: {
    fontSize: 16,
    fontWeight: '700',
    minWidth: 56,
    textAlign: 'center',
  },
  tagRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  tagBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  tagDot: {
    width: 12,
    height: 12,
    borderRadius: 6,
  },
  tagLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
});
