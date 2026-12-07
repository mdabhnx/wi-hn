import React, { useState } from 'react';
import {
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  DateTimePicker,
  type DateTimePickerChangeEvent,
} from '@expo/ui/community/datetime-picker';
import { Ionicons } from '@expo/vector-icons';
import { useTheme } from '@/context/ThemeContext';
import { NOTE_COLOR_TAGS, getTagColor } from '@/theme/colors';
import type { NoteColorTag } from '@/types/note';
import type {
  Todo,
  TodoPriority,
  TodoRepeatRule,
} from '@/types/todo';

export interface TodoFormValues {
  title: string;
  description: string;
  priority: TodoPriority;
  colorTag: NoteColorTag;
  reminderAt: number | null;
  escalationDelaySec: number;
  repeatRule: TodoRepeatRule;
}

interface TodoEditorSheetProps {
  visible: boolean;
  todo: Todo | null;
  defaultEscalationDelaySec: number;
  onClose: () => void;
  onSave: (values: TodoFormValues) => Promise<void>;
  onDelete?: (todo: Todo) => void;
}

const PRIORITIES: { id: TodoPriority; label: string }[] = [
  { id: 'low', label: 'Low' },
  { id: 'medium', label: 'Medium' },
  { id: 'high', label: 'High' },
];

const ESCALATION_OPTIONS: { sec: number; label: string }[] = [
  { sec: 30, label: '30s' },
  { sec: 60, label: '1 min' },
  { sec: 120, label: '2 min' },
  { sec: 300, label: '5 min' },
];

const REPEAT_OPTIONS: { id: TodoRepeatRule; label: string }[] = [
  { id: 'none', label: 'Once' },
  { id: 'daily', label: 'Daily' },
  { id: 'weekly', label: 'Weekly' },
];

function TodoEditorBody({
  todo,
  defaultEscalationDelaySec,
  onClose,
  onSave,
  onDelete,
}: Omit<TodoEditorSheetProps, 'visible'>) {
  const { colors, isDark } = useTheme();
  const insets = useSafeAreaInsets();

  const [minDate] = useState<Date>(() => new Date());
  const [title, setTitle] = useState(todo?.title ?? '');
  const [description, setDescription] = useState(todo?.description ?? '');
  const [priority, setPriority] = useState<TodoPriority>(
    todo?.priority ?? 'medium'
  );
  const [colorTag, setColorTag] = useState<NoteColorTag>(
    todo?.colorTag ?? 'none'
  );
  const [hasReminder, setHasReminder] = useState(
    todo ? todo.reminderAt !== null : true
  );
  const [reminderDate, setReminderDate] = useState<Date>(() =>
    todo?.reminderAt !== null && todo?.reminderAt !== undefined
      ? new Date(todo.reminderAt)
      : new Date(Date.now() + 15 * 60 * 1000)
  );
  const [escalationDelaySec, setEscalationDelaySec] = useState(
    todo?.escalationDelaySec ?? defaultEscalationDelaySec
  );
  const [repeatRule, setRepeatRule] = useState<TodoRepeatRule>(
    todo?.repeatRule ?? 'none'
  );
  const [androidPickerMode, setAndroidPickerMode] = useState<
    'date' | 'time' | null
  >(null);
  const [showIosPicker, setShowIosPicker] = useState(false);
  const [saving, setSaving] = useState(false);

  const setPresetMinutes = (minutes: number) => {
    setHasReminder(true);
    setReminderDate(new Date(Date.now() + minutes * 60 * 1000));
  };

  const setTonight8Pm = () => {
    const d = new Date();
    d.setHours(20, 0, 0, 0);
    if (d.getTime() <= Date.now()) {
      d.setDate(d.getDate() + 1);
    }
    setHasReminder(true);
    setReminderDate(d);
  };

  const setTomorrow9Am = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    d.setHours(9, 0, 0, 0);
    setHasReminder(true);
    setReminderDate(d);
  };

  const handleDateChange = (
    _event: DateTimePickerChangeEvent,
    selected: Date
  ) => {
    if (Platform.OS === 'android') {
      const currentMode = androidPickerMode;
      setAndroidPickerMode(null);
      if (currentMode === 'date') {
        const merged = new Date(reminderDate);
        merged.setFullYear(
          selected.getFullYear(),
          selected.getMonth(),
          selected.getDate()
        );
        setReminderDate(merged);
        setAndroidPickerMode('time');
        return;
      }
      if (currentMode === 'time') {
        const merged = new Date(reminderDate);
        merged.setHours(selected.getHours(), selected.getMinutes(), 0, 0);
        setReminderDate(merged);
        return;
      }
    }
    setReminderDate(selected);
  };

  const handleSubmit = async () => {
    const trimmed = title.trim();
    if (!trimmed || saving) return;

    setSaving(true);
    try {
      await onSave({
        title: trimmed,
        description,
        priority,
        colorTag,
        reminderAt: hasReminder ? reminderDate.getTime() : null,
        escalationDelaySec,
        repeatRule: hasReminder ? repeatRule : 'none',
      });
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const formattedReminder = reminderDate.toLocaleString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });

  const canSubmit = title.trim().length > 0 && !saving;

  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.backdrop}
    >
      <Pressable style={styles.dismissArea} onPress={onClose} />

      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            paddingBottom: Math.max(insets.bottom, 20),
          },
        ]}
      >
        <View style={[styles.handle, { backgroundColor: colors.border }]} />

        <View style={styles.headerRow}>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            {todo ? 'Edit Todo' : 'New Todo'}
          </Text>
          <View style={styles.headerActions}>
            {todo && onDelete ? (
              <Pressable
                onPress={() => onDelete(todo)}
                hitSlop={8}
                style={[
                  styles.iconCircle,
                  { backgroundColor: colors.dangerSoft },
                ]}
                accessibilityLabel="Delete todo"
              >
                <Ionicons
                  name="trash-outline"
                  size={18}
                  color={colors.danger}
                />
              </Pressable>
            ) : null}
            <Pressable
              onPress={onClose}
              hitSlop={8}
              style={[
                styles.iconCircle,
                { backgroundColor: colors.surfaceSecondary },
              ]}
              accessibilityLabel="Close"
            >
              <Ionicons name="close" size={18} color={colors.textSecondary} />
            </Pressable>
          </View>
        </View>

        <ScrollView
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.scrollContent}
        >
          <TextInput
            value={title}
            onChangeText={setTitle}
            placeholder="What needs to be done?"
            placeholderTextColor={colors.textMuted}
            autoFocus={!todo}
            style={[
              styles.titleInput,
              {
                color: colors.text,
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          />

          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Add notes or context (optional)"
            placeholderTextColor={colors.textMuted}
            multiline
            style={[
              styles.descInput,
              {
                color: colors.text,
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          />

          <View style={styles.rowBetween}>
            <View style={styles.halfCol}>
              <Text style={[styles.label, { color: colors.textMuted }]}>
                PRIORITY
              </Text>
              <View style={styles.pillRow}>
                {PRIORITIES.map((p) => {
                  const active = priority === p.id;
                  return (
                    <Pressable
                      key={p.id}
                      onPress={() => setPriority(p.id)}
                      style={[
                        styles.segmentPill,
                        {
                          backgroundColor: active
                            ? colors.accent
                            : colors.surfaceSecondary,
                          borderColor: active ? colors.accent : colors.border,
                        },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentPillText,
                          {
                            color: active
                              ? colors.accentText
                              : colors.textSecondary,
                          },
                        ]}
                      >
                        {p.label}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>
            </View>
          </View>

          <View>
            <Text style={[styles.label, { color: colors.textMuted }]}>
              COLOR TAG
            </Text>
            <View style={styles.colorRow}>
              {NOTE_COLOR_TAGS.map((tag) => {
                const swatch = getTagColor(tag.id, isDark);
                const active = colorTag === tag.id;
                return (
                  <Pressable
                    key={tag.id}
                    onPress={() => setColorTag(tag.id)}
                    style={[
                      styles.colorDotWrap,
                      {
                        borderColor: active ? colors.accent : colors.border,
                        backgroundColor: colors.surfaceSecondary,
                      },
                    ]}
                  >
                    {swatch ? (
                      <View
                        style={[styles.colorDot, { backgroundColor: swatch }]}
                      />
                    ) : (
                      <Ionicons
                        name="ban-outline"
                        size={14}
                        color={colors.textMuted}
                      />
                    )}
                  </Pressable>
                );
              })}
            </View>
          </View>

          <View
            style={[
              styles.reminderBox,
              {
                backgroundColor: colors.surfaceSecondary,
                borderColor: colors.border,
              },
            ]}
          >
            <View style={styles.reminderHeader}>
              <View style={styles.reminderTitleRow}>
                <Ionicons
                  name="alarm-outline"
                  size={20}
                  color={hasReminder ? colors.accent : colors.textMuted}
                />
                <View>
                  <Text style={[styles.reminderTitle, { color: colors.text }]}>
                    Reminder & Alarm
                  </Text>
                  <Text
                    style={[styles.reminderSub, { color: colors.textSecondary }]}
                  >
                    Sends in-app alert, then alarms if unacknowledged
                  </Text>
                </View>
              </View>
              <Switch
                value={hasReminder}
                onValueChange={setHasReminder}
                trackColor={{
                  false: colors.border,
                  true: colors.accent,
                }}
                thumbColor="#FFFFFF"
              />
            </View>

            {hasReminder ? (
              <View style={styles.reminderBody}>
                <View style={styles.presetRow}>
                  <Pressable
                    onPress={() => setPresetMinutes(2)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: colors.accent }]}>
                      +2m
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPresetMinutes(15)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: colors.accent }]}>
                      +15m
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setPresetMinutes(60)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: colors.accent }]}>
                      +1h
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={setTonight8Pm}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: colors.accent }]}>
                      8 PM
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={setTomorrow9Am}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: colors.surface,
                        borderColor: colors.border,
                      },
                    ]}
                  >
                    <Text style={[styles.presetText, { color: colors.accent }]}>
                      9 AM
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    if (Platform.OS === 'android') {
                      setAndroidPickerMode('date');
                    } else {
                      setShowIosPicker((prev) => !prev);
                    }
                  }}
                  style={[
                    styles.dateTrigger,
                    {
                      backgroundColor: colors.surface,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <Ionicons
                    name="calendar-outline"
                    size={18}
                    color={colors.accent}
                  />
                  <Text style={[styles.dateText, { color: colors.text }]}>
                    {formattedReminder}
                  </Text>
                  <Text style={[styles.changeLink, { color: colors.accent }]}>
                    Change
                  </Text>
                </Pressable>

                {Platform.OS === 'ios' && showIosPicker ? (
                  <View style={styles.pickerWrap}>
                    <DateTimePicker
                      value={reminderDate}
                      mode="datetime"
                      display="compact"
                      minimumDate={minDate}
                      themeVariant={isDark ? 'dark' : 'light'}
                      accentColor={colors.accent}
                      onValueChange={handleDateChange}
                    />
                  </View>
                ) : null}

                {Platform.OS === 'web' && showIosPicker ? (
                  <View style={styles.pickerWrap}>
                    <DateTimePicker
                      value={reminderDate}
                      mode="datetime"
                      onValueChange={handleDateChange}
                    />
                  </View>
                ) : null}

                {Platform.OS === 'android' && androidPickerMode ? (
                  <DateTimePicker
                    value={reminderDate}
                    mode={androidPickerMode}
                    minimumDate={androidPickerMode === 'date' ? minDate : undefined}
                    themeVariant={isDark ? 'dark' : 'light'}
                    accentColor={colors.accent}
                    onValueChange={handleDateChange}
                    onDismiss={() => setAndroidPickerMode(null)}
                  />
                ) : null}

                <View style={styles.subSection}>
                  <Text style={[styles.label, { color: colors.textMuted }]}>
                    ESCALATE TO ALARM AFTER
                  </Text>
                  <View style={styles.pillRow}>
                    {ESCALATION_OPTIONS.map((opt) => {
                      const active = escalationDelaySec === opt.sec;
                      return (
                        <Pressable
                          key={opt.sec}
                          onPress={() => setEscalationDelaySec(opt.sec)}
                          style={[
                            styles.segmentPill,
                            {
                              backgroundColor: active
                                ? colors.accent
                                : colors.surface,
                              borderColor: active
                                ? colors.accent
                                : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.segmentPillText,
                              {
                                color: active
                                  ? colors.accentText
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>

                <View style={styles.subSection}>
                  <Text style={[styles.label, { color: colors.textMuted }]}>
                    REPEAT
                  </Text>
                  <View style={styles.pillRow}>
                    {REPEAT_OPTIONS.map((opt) => {
                      const active = repeatRule === opt.id;
                      return (
                        <Pressable
                          key={opt.id}
                          onPress={() => setRepeatRule(opt.id)}
                          style={[
                            styles.segmentPill,
                            {
                              backgroundColor: active
                                ? colors.accent
                                : colors.surface,
                              borderColor: active
                                ? colors.accent
                                : colors.border,
                            },
                          ]}
                        >
                          <Text
                            style={[
                              styles.segmentPillText,
                              {
                                color: active
                                  ? colors.accentText
                                  : colors.textSecondary,
                              },
                            ]}
                          >
                            {opt.label}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </View>
                </View>
              </View>
            ) : null}
          </View>
        </ScrollView>

        <Pressable
          onPress={handleSubmit}
          disabled={!canSubmit}
          style={({ pressed }) => [
            styles.saveButton,
            {
              backgroundColor: canSubmit
                ? colors.accent
                : colors.surfaceSecondary,
              opacity: pressed && canSubmit ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons
            name={todo ? 'checkmark' : 'add-circle-outline'}
            size={20}
            color={canSubmit ? colors.accentText : colors.textMuted}
          />
          <Text
            style={[
              styles.saveButtonText,
              {
                color: canSubmit ? colors.accentText : colors.textMuted,
              },
            ]}
          >
            {saving ? 'Saving...' : todo ? 'Save Changes' : 'Create Todo'}
          </Text>
        </Pressable>
      </View>
    </KeyboardAvoidingView>
  );
}

export function TodoEditorSheet({
  visible,
  todo,
  defaultEscalationDelaySec,
  onClose,
  onSave,
  onDelete,
}: TodoEditorSheetProps) {
  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={onClose}
    >
      {visible ? (
        <TodoEditorBody
          key={todo ? `edit-${todo.id}` : 'create-new'}
          todo={todo}
          defaultEscalationDelaySec={defaultEscalationDelaySec}
          onClose={onClose}
          onSave={onSave}
          onDelete={onDelete}
        />
      ) : null}
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  dismissArea: {
    flex: 1,
  },
  sheet: {
    maxHeight: '88%',
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerTitle: {
    fontSize: 20,
    fontWeight: '800',
  },
  headerActions: {
    flexDirection: 'row',
    gap: 8,
  },
  iconCircle: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 8,
  },
  titleInput: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 16,
    fontWeight: '600',
  },
  descInput: {
    borderRadius: 16,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 11,
    fontSize: 14.5,
    minHeight: 70,
    textAlignVertical: 'top',
  },
  rowBetween: {
    flexDirection: 'row',
    gap: 12,
  },
  halfCol: {
    flex: 1,
  },
  label: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.7,
    marginBottom: 6,
  },
  pillRow: {
    flexDirection: 'row',
    gap: 8,
  },
  segmentPill: {
    flex: 1,
    paddingVertical: 9,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentPillText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  colorRow: {
    flexDirection: 'row',
    gap: 10,
  },
  colorDotWrap: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  colorDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
  },
  reminderBox: {
    borderRadius: 18,
    borderWidth: 1,
    padding: 14,
    gap: 12,
  },
  reminderHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  reminderTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flex: 1,
  },
  reminderTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  reminderSub: {
    fontSize: 11.5,
    marginTop: 1,
  },
  reminderBody: {
    gap: 12,
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 11,
    paddingVertical: 7,
    borderRadius: 10,
    borderWidth: 1,
  },
  presetText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  dateTrigger: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  dateText: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
  },
  changeLink: {
    fontSize: 13,
    fontWeight: '700',
  },
  pickerWrap: {
    alignItems: 'flex-start',
  },
  subSection: {
    gap: 2,
  },
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 15,
    borderRadius: 16,
  },
  saveButtonText: {
    fontSize: 15.5,
    fontWeight: '800',
  },
});
