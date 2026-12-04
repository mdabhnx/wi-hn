import React, { useCallback, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { getNotesCount } from '@/db/notesRepo';
import {
  FONT_OPTIONS,
  MAX_FONT_SIZE,
  MIN_FONT_SIZE,
} from '@/theme/fonts';
import type { FontFamilyId, ThemeMode } from '@/types/note';

const THEME_OPTIONS: {
  mode: ThemeMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  previewBg: string;
  previewLine: string;
}[] = [
  {
    mode: 'light',
    label: 'Light',
    icon: 'sunny-outline',
    previewBg: '#F2F8F6',
    previewLine: '#0D9488',
  },
  {
    mode: 'dark',
    label: 'Dark',
    icon: 'moon-outline',
    previewBg: '#111E1B',
    previewLine: '#14B8A6',
  },
  {
    mode: 'system',
    label: 'System',
    icon: 'phone-portrait-outline',
    previewBg: '#46635C',
    previewLine: '#ECF7F4',
  },
];

export default function SettingsScreen() {
  const db = useSQLiteContext();
  const { lockApp, changePasscode } = useAuth();
  const {
    colors,
    themeMode,
    setThemeMode,
    defaultFontFamily,
    defaultFontSize,
    setEditorDefaults,
  } = useTheme();

  const [notesCount, setNotesCount] = useState(0);
  const [pinModalOpen, setPinModalOpen] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);
  const [pinSuccess, setPinSuccess] = useState<string | null>(null);

  useFocusEffect(
    useCallback(() => {
      getNotesCount(db).then(setNotesCount);
    }, [db])
  );

  const handleSelectTheme = async (mode: ThemeMode) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    await setThemeMode(mode);
  };

  const handleSelectDefaultFont = async (fontId: FontFamilyId) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    await setEditorDefaults(fontId, defaultFontSize);
  };

  const handleAdjustDefaultSize = async (delta: number) => {
    const next = Math.min(
      MAX_FONT_SIZE,
      Math.max(MIN_FONT_SIZE, defaultFontSize + delta)
    );
    if (next !== defaultFontSize) {
      if (Platform.OS !== 'web') {
        Haptics.selectionAsync().catch(() => {});
      }
      await setEditorDefaults(defaultFontFamily, next);
    }
  };

  const openPinModal = () => {
    setCurrentPin('');
    setNewPin('');
    setConfirmPin('');
    setPinError(null);
    setPinSuccess(null);
    setPinModalOpen(true);
  };

  const handleSaveNewPin = async () => {
    setPinError(null);
    setPinSuccess(null);

    if (!/^\d{6}$/.test(currentPin)) {
      setPinError('Enter your current 6-digit passcode.');
      return;
    }
    if (!/^\d{6}$/.test(newPin)) {
      setPinError('New passcode must be exactly 6 digits.');
      return;
    }
    if (newPin !== confirmPin) {
      setPinError('New passcodes do not match.');
      return;
    }

    const res = await changePasscode(currentPin, newPin);
    if (!res.ok) {
      setPinError(res.error ?? 'Failed to update passcode.');
      return;
    }

    if (Platform.OS !== 'web') {
      Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
    }
    setPinSuccess('Passcode updated in database.');
    setTimeout(() => {
      setPinModalOpen(false);
    }, 800);
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: colors.borderSubtle }]}>
        <Pressable
          onPress={() => router.back()}
          style={[
            styles.backBtn,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
          accessibilityLabel="Back to notes"
        >
          <Ionicons name="chevron-back" size={20} color={colors.text} />
        </Pressable>
        <Text style={[styles.headerTitle, { color: colors.text }]}>
          Settings
        </Text>
        <View style={styles.headerSpacer} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Appearance */}
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          APPEARANCE
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Color Theme
          </Text>
          <Text style={[styles.cardSub, { color: colors.textSecondary }]}>
            Switch between Light and Dark mode at any time.
          </Text>

          <View style={styles.themeGrid}>
            {THEME_OPTIONS.map((opt) => {
              const selected = themeMode === opt.mode;
              return (
                <Pressable
                  key={opt.mode}
                  onPress={() => handleSelectTheme(opt.mode)}
                  style={[
                    styles.themeCard,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: selected ? colors.accent : colors.border,
                      borderWidth: selected ? 2 : 1,
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.themeSwatch,
                      { backgroundColor: opt.previewBg },
                    ]}
                  >
                    <View
                      style={[
                        styles.swatchBar,
                        { backgroundColor: opt.previewLine, opacity: 0.85 },
                      ]}
                    />
                    <View
                      style={[
                        styles.swatchBarShort,
                        { backgroundColor: opt.previewLine, opacity: 0.45 },
                      ]}
                    />
                  </View>
                  <View style={styles.themeLabelRow}>
                    <Ionicons
                      name={opt.icon}
                      size={15}
                      color={selected ? colors.accent : colors.textSecondary}
                    />
                    <Text
                      style={[
                        styles.themeLabel,
                        {
                          color: selected ? colors.accent : colors.text,
                          fontWeight: selected ? '700' : '500',
                        },
                      ]}
                    >
                      {opt.label}
                    </Text>
                  </View>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Default Typography */}
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          DEFAULT EDITOR TYPOGRAPHY
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Text style={[styles.cardTitle, { color: colors.text }]}>
            Default Font for New Notes
          </Text>
          <View style={styles.fontChips}>
            {FONT_OPTIONS.map((font) => {
              const selected = defaultFontFamily === font.id;
              return (
                <Pressable
                  key={font.id}
                  onPress={() => handleSelectDefaultFont(font.id)}
                  style={[
                    styles.fontChip,
                    {
                      backgroundColor: selected
                        ? colors.accentSoft
                        : colors.surfaceSecondary,
                      borderColor: selected ? colors.accent : colors.border,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.fontChipText,
                      font.previewFamily
                        ? { fontFamily: font.previewFamily }
                        : undefined,
                      { color: selected ? colors.accent : colors.text },
                    ]}
                  >
                    {font.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

          <View style={styles.sizeRow}>
            <View>
              <Text style={[styles.rowTitle, { color: colors.text }]}>
                Default Font Size
              </Text>
              <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                Applies to newly created notes
              </Text>
            </View>
            <View style={styles.stepper}>
              <Pressable
                onPress={() => handleAdjustDefaultSize(-1)}
                style={[
                  styles.stepperBtn,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="remove" size={18} color={colors.text} />
              </Pressable>
              <Text style={[styles.stepperValue, { color: colors.text }]}>
                {defaultFontSize}pt
              </Text>
              <Pressable
                onPress={() => handleAdjustDefaultSize(1)}
                style={[
                  styles.stepperBtn,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Ionicons name="add" size={18} color={colors.text} />
              </Pressable>
            </View>
          </View>
        </View>

        {/* Security */}
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          SECURITY & PASSCODE
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <Pressable onPress={openPinModal} style={styles.actionRow}>
            <View style={styles.actionLeft}>
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: colors.accentSoft },
                ]}
              >
                <Ionicons name="key-outline" size={18} color={colors.accent} />
              </View>
              <View>
                <Text style={[styles.rowTitle, { color: colors.text }]}>
                  Change Passcode
                </Text>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  Stored locally in SQLite
                </Text>
              </View>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textMuted}
            />
          </Pressable>

          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />

          <Pressable onPress={lockApp} style={styles.actionRow}>
            <View style={styles.actionLeft}>
              <View
                style={[
                  styles.rowIcon,
                  { backgroundColor: colors.dangerSoft },
                ]}
              >
                <Ionicons
                  name="lock-closed-outline"
                  size={18}
                  color={colors.danger}
                />
              </View>
              <View>
                <Text style={[styles.rowTitle, { color: colors.danger }]}>
                  Lock App Now
                </Text>
                <Text style={[styles.rowSub, { color: colors.textSecondary }]}>
                  Require passcode immediately
                </Text>
              </View>
            </View>
            <Ionicons
              name="chevron-forward"
              size={18}
              color={colors.textMuted}
            />
          </Pressable>
        </View>

        {/* Storage */}
        <Text style={[styles.sectionLabel, { color: colors.textSecondary }]}>
          DATABASE
        </Text>
        <View
          style={[
            styles.card,
            { backgroundColor: colors.surface, borderColor: colors.border },
          ]}
        >
          <View style={styles.statRow}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>
              Engine
            </Text>
            <Text style={[styles.statVal, { color: colors.textSecondary }]}>
              SQLite (On-device)
            </Text>
          </View>
          <View style={[styles.divider, { backgroundColor: colors.borderSubtle }]} />
          <View style={styles.statRow}>
            <Text style={[styles.rowTitle, { color: colors.text }]}>
              Total Notes
            </Text>
            <Text style={[styles.statVal, { color: colors.textSecondary }]}>
              {notesCount}
            </Text>
          </View>
        </View>
      </ScrollView>

      {/* Change Passcode Modal */}
      <Modal
        visible={pinModalOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPinModalOpen(false)}
      >
        <View style={styles.modalBackdrop}>
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: colors.surfaceElevated,
                borderColor: colors.border,
              },
            ]}
          >
            <Text style={[styles.modalTitle, { color: colors.text }]}>
              Change Passcode
            </Text>
            <Text style={[styles.modalSub, { color: colors.textSecondary }]}>
              Enter your current 6-digit PIN and choose a new one.
            </Text>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Current PIN
              </Text>
              <TextInput
                value={currentPin}
                onChangeText={setCurrentPin}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="••••••"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.pinInput,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                New PIN (6 digits)
              </Text>
              <TextInput
                value={newPin}
                onChangeText={setNewPin}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="••••••"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.pinInput,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            <View style={styles.inputGroup}>
              <Text style={[styles.inputLabel, { color: colors.textSecondary }]}>
                Confirm New PIN
              </Text>
              <TextInput
                value={confirmPin}
                onChangeText={setConfirmPin}
                keyboardType="number-pad"
                secureTextEntry
                maxLength={6}
                placeholder="••••••"
                placeholderTextColor={colors.textMuted}
                style={[
                  styles.pinInput,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                    color: colors.text,
                  },
                ]}
              />
            </View>

            {pinError ? (
              <Text style={[styles.feedbackText, { color: colors.danger }]}>
                {pinError}
              </Text>
            ) : null}
            {pinSuccess ? (
              <Text style={[styles.feedbackText, { color: colors.success }]}>
                {pinSuccess}
              </Text>
            ) : null}

            <View style={styles.modalActions}>
              <Pressable
                onPress={() => setPinModalOpen(false)}
                style={[
                  styles.modalBtn,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                <Text style={[styles.modalBtnText, { color: colors.text }]}>
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={handleSaveNewPin}
                style={[
                  styles.modalBtn,
                  { backgroundColor: colors.accent, borderColor: colors.accent },
                ]}
              >
                <Text
                  style={[styles.modalBtnText, { color: colors.accentText }]}
                >
                  Update PIN
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '700',
  },
  headerSpacer: {
    width: 40,
  },
  scrollContent: {
    padding: 20,
    paddingBottom: 40,
  },
  sectionLabel: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.8,
    marginBottom: 8,
    marginTop: 14,
    marginLeft: 4,
  },
  card: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 16,
    marginBottom: 8,
  },
  cardTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  cardSub: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 14,
  },
  themeGrid: {
    flexDirection: 'row',
    gap: 10,
  },
  themeCard: {
    flex: 1,
    borderRadius: 14,
    padding: 10,
    alignItems: 'center',
    gap: 8,
  },
  themeSwatch: {
    width: '100%',
    height: 44,
    borderRadius: 9,
    padding: 8,
    justifyContent: 'center',
    gap: 5,
  },
  swatchBar: {
    width: '72%',
    height: 5,
    borderRadius: 3,
  },
  swatchBarShort: {
    width: '48%',
    height: 5,
    borderRadius: 3,
  },
  themeLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  themeLabel: {
    fontSize: 13,
  },
  fontChips: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 12,
    marginBottom: 14,
  },
  fontChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 12,
    borderWidth: 1,
  },
  fontChipText: {
    fontSize: 15,
    fontWeight: '600',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 12,
  },
  sizeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepper: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  stepperBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperValue: {
    fontSize: 15,
    fontWeight: '700',
    minWidth: 42,
    textAlign: 'center',
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  actionLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  rowIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rowTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  rowSub: {
    fontSize: 12,
    marginTop: 1,
  },
  statRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 4,
  },
  statVal: {
    fontSize: 14,
    fontWeight: '500',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.55)',
    justifyContent: 'center',
    padding: 24,
  },
  modalCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 20,
    gap: 12,
  },
  modalTitle: {
    fontSize: 19,
    fontWeight: '700',
  },
  modalSub: {
    fontSize: 13,
    lineHeight: 18,
  },
  inputGroup: {
    gap: 6,
  },
  inputLabel: {
    fontSize: 12,
    fontWeight: '600',
  },
  pinInput: {
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 14,
    fontSize: 18,
    letterSpacing: 6,
  },
  feedbackText: {
    fontSize: 13,
    fontWeight: '600',
  },
  modalActions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 6,
  },
  modalBtn: {
    flex: 1,
    height: 44,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
});
