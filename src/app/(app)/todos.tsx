import React, { useCallback, useEffect, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { ExtendReminderSheet } from '@/components/todo/ExtendReminderSheet';
import {
  TodoEditorSheet,
  type TodoFormValues,
} from '@/components/todo/TodoEditorSheet';
import { useReminderAlarm } from '@/context/ReminderAlarmContext';
import { useSync } from '@/context/SyncContext';
import { useTheme } from '@/context/ThemeContext';
import { DEFAULT_ESCALATION_DELAY_SEC } from '@/db/database';
import { getReminderPreferences } from '@/db/settingsRepo';
import {
  createTodo,
  deleteTodo,
  getTodoCounts,
  getTodos,
  toggleTodoCompleted,
  updateTodo,
} from '@/db/todosRepo';
import { getTagColor } from '@/theme/colors';
import type { Todo, TodoFilter } from '@/types/todo';
import { subscribeOpenNewTodo } from '@/utils/dockActions';
import {
  cancelTodoNotifications,
  formatDelayLabel,
} from '@/utils/notifications';

const FILTERS: { id: TodoFilter; label: string }[] = [
  { id: 'active', label: 'Active' },
  { id: 'reminders', label: 'Reminders' },
  { id: 'completed', label: 'Completed' },
  { id: 'all', label: 'All' },
];

function formatReminderTime(timestamp: number): string {
  const target = new Date(timestamp);
  const now = new Date();
  const isToday =
    target.getFullYear() === now.getFullYear() &&
    target.getMonth() === now.getMonth() &&
    target.getDate() === now.getDate();

  const tomorrow = new Date(now);
  tomorrow.setDate(tomorrow.getDate() + 1);
  const isTomorrow =
    target.getFullYear() === tomorrow.getFullYear() &&
    target.getMonth() === tomorrow.getMonth() &&
    target.getDate() === tomorrow.getDate();

  const timePart = target.toLocaleTimeString(undefined, {
    hour: 'numeric',
    minute: '2-digit',
  });

  if (isToday) return `Today · ${timePart}`;
  if (isTomorrow) return `Tomorrow · ${timePart}`;
  return `${target.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
  })} · ${timePart}`;
}

export default function TodosScreen() {
  const db = useSQLiteContext();
  const { colors, isDark } = useTheme();
  const {
    todosVersion,
    refreshReminders,
    syncTodoNotifications,
    acknowledgeTodo,
    extendTodoReminder,
  } = useReminderAlarm();
  const { syncVersion } = useSync();

  const [todos, setTodos] = useState<Todo[]>([]);
  const [counts, setCounts] = useState({
    active: 0,
    completed: 0,
    withReminders: 0,
  });
  const [filter, setFilter] = useState<TodoFilter>('active');
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [defaultEscalationSec, setDefaultEscalationSec] = useState(
    DEFAULT_ESCALATION_DELAY_SEC
  );

  const [editorVisible, setEditorVisible] = useState(false);
  const [editingTodo, setEditingTodo] = useState<Todo | null>(null);
  const [extendTarget, setExtendTarget] = useState<Todo | null>(null);
  const [todoToDelete, setTodoToDelete] = useState<Todo | null>(null);

  const loadTodos = useCallback(
    async (activeFilter: TodoFilter, query: string) => {
      try {
        const [items, nextCounts, prefs] = await Promise.all([
          getTodos(db, { filter: activeFilter, searchQuery: query }),
          getTodoCounts(db),
          getReminderPreferences(db),
        ]);
        setTodos(items);
        setCounts(nextCounts);
        setDefaultEscalationSec(prefs.defaultEscalationDelaySec);
      } finally {
        setIsLoading(false);
      }
    },
    [db]
  );

  useFocusEffect(
    useCallback(() => {
      loadTodos(filter, searchQuery);
    }, [filter, loadTodos, searchQuery])
  );

  useEffect(() => {
    loadTodos(filter, searchQuery);
  }, [filter, loadTodos, searchQuery, todosVersion, syncVersion]);

  useEffect(() => {
    return subscribeOpenNewTodo(() => {
      setEditingTodo(null);
      setEditorVisible(true);
    });
  }, []);

  const handleOpenNew = () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    setEditingTodo(null);
    setEditorVisible(true);
  };

  const handleSaveTodo = async (values: TodoFormValues) => {
    if (editingTodo) {
      await cancelTodoNotifications(
        editingTodo.reminderNotificationId,
        editingTodo.alarmNotificationId
      );
      const updated = await updateTodo(db, editingTodo.id, values);
      if (updated) {
        await syncTodoNotifications(updated);
      }
    } else {
      const created = await createTodo(db, values);
      await syncTodoNotifications(created);
    }
    await refreshReminders();
    await loadTodos(filter, searchQuery);
  };

  const handleToggleComplete = async (todo: Todo) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    await cancelTodoNotifications(
      todo.reminderNotificationId,
      todo.alarmNotificationId
    );
    const { todo: updated } = await toggleTodoCompleted(
      db,
      todo.id,
      !todo.isCompleted
    );
    if (updated && !updated.isCompleted && updated.reminderState === 'scheduled') {
      await syncTodoNotifications(updated);
    }
    await refreshReminders();
    await loadTodos(filter, searchQuery);
  };

  const handleConfirmDelete = async () => {
    if (!todoToDelete) return;
    const target = todoToDelete;
    setTodoToDelete(null);
    setEditorVisible(false);
    await cancelTodoNotifications(
      target.reminderNotificationId,
      target.alarmNotificationId
    );
    await deleteTodo(db, target.id);
    await refreshReminders();
    await loadTodos(filter, searchQuery);
  };

  const renderTodoCard = ({ item }: { item: Todo }) => {
    const tagColor = getTagColor(item.colorTag, isDark);
    const isAlarming = item.reminderState === 'alarming' && !item.isCompleted;
    const isReminding = item.reminderState === 'reminding' && !item.isCompleted;
    const isScheduled =
      item.reminderState === 'scheduled' &&
      item.reminderAt !== null &&
      !item.isCompleted;

    const priorityColor =
      item.priority === 'high'
        ? colors.danger
        : item.priority === 'medium'
          ? colors.accent
          : colors.textMuted;

    return (
      <Pressable
        onPress={() => {
          setEditingTodo(item);
          setEditorVisible(true);
        }}
        style={({ pressed }) => [
          styles.card,
          {
            backgroundColor: colors.surface,
            borderColor: isAlarming
              ? colors.danger
              : isReminding
                ? colors.accent
                : colors.border,
            shadowColor: colors.shadowColor,
            opacity: pressed ? 0.92 : item.isCompleted ? 0.72 : 1,
          },
        ]}
      >
        {tagColor ? (
          <View style={[styles.tagStripe, { backgroundColor: tagColor }]} />
        ) : null}

        <View style={styles.cardInner}>
          <View style={styles.cardTopRow}>
            <Pressable
              onPress={() => handleToggleComplete(item)}
              hitSlop={10}
              accessibilityLabel={
                item.isCompleted ? 'Mark incomplete' : 'Mark complete'
              }
              style={[
                styles.checkbox,
                {
                  borderColor: item.isCompleted
                    ? colors.accent
                    : priorityColor,
                  backgroundColor: item.isCompleted
                    ? colors.accent
                    : 'transparent',
                },
              ]}
            >
              {item.isCompleted ? (
                <Ionicons name="checkmark" size={14} color={colors.accentText} />
              ) : null}
            </Pressable>

            <View style={styles.contentCol}>
              <View style={styles.titleRow}>
                <Text
                  numberOfLines={2}
                  style={[
                    styles.cardTitle,
                    {
                      color: item.isCompleted ? colors.textMuted : colors.text,
                      textDecorationLine: item.isCompleted
                        ? 'line-through'
                        : 'none',
                    },
                  ]}
                >
                  {item.title}
                </Text>

                <Pressable
                  onPress={() => setTodoToDelete(item)}
                  hitSlop={8}
                  accessibilityLabel="Delete todo"
                >
                  <Ionicons
                    name="trash-outline"
                    size={17}
                    color={colors.textMuted}
                  />
                </Pressable>
              </View>

              {item.description.trim().length > 0 ? (
                <Text
                  numberOfLines={2}
                  style={[styles.cardDesc, { color: colors.textSecondary }]}
                >
                  {item.description}
                </Text>
              ) : null}

              <View style={styles.metaRow}>
                <View
                  style={[
                    styles.priorityPill,
                    { backgroundColor: colors.surfaceSecondary },
                  ]}
                >
                  <View
                    style={[
                      styles.priorityDot,
                      { backgroundColor: priorityColor },
                    ]}
                  />
                  <Text
                    style={[styles.priorityText, { color: colors.textSecondary }]}
                  >
                    {item.priority}
                  </Text>
                </View>

                {item.repeatRule !== 'none' ? (
                  <View
                    style={[
                      styles.metaPill,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Ionicons name="repeat" size={11} color={colors.accent} />
                    <Text style={[styles.metaPillText, { color: colors.accent }]}>
                      {item.repeatRule}
                    </Text>
                  </View>
                ) : null}

                {item.reminderAt !== null ? (
                  <View
                    style={[
                      styles.metaPill,
                      {
                        backgroundColor: isAlarming
                          ? colors.dangerSoft
                          : isReminding || isScheduled
                            ? colors.accentSoft
                            : colors.surfaceSecondary,
                      },
                    ]}
                  >
                    <Ionicons
                      name={isAlarming ? 'alarm' : 'notifications-outline'}
                      size={11}
                      color={
                        isAlarming
                          ? colors.danger
                          : isReminding || isScheduled
                            ? colors.accent
                            : colors.textMuted
                      }
                    />
                    <Text
                      style={[
                        styles.metaPillText,
                        {
                          color: isAlarming
                            ? colors.danger
                            : isReminding || isScheduled
                              ? colors.accent
                              : colors.textMuted,
                        },
                      ]}
                    >
                      {isAlarming
                        ? 'Alarming!'
                        : isReminding
                          ? 'Reminding…'
                          : item.reminderState === 'acknowledged'
                            ? 'Acknowledged'
                            : `${formatReminderTime(item.reminderAt)} · ${formatDelayLabel(item.escalationDelaySec)}`}
                    </Text>
                  </View>
                ) : null}
              </View>

              {(isAlarming || isReminding) ? (
                <View style={styles.inlineAlertActions}>
                  <Pressable
                    onPress={() => acknowledgeTodo(item.id, false)}
                    style={[
                      styles.inlineBtn,
                      { backgroundColor: colors.surfaceSecondary },
                    ]}
                  >
                    <Text style={[styles.inlineBtnText, { color: colors.text }]}>
                      Acknowledge
                    </Text>
                  </Pressable>
                  <Pressable
                    onPress={() => setExtendTarget(item)}
                    style={[
                      styles.inlineBtn,
                      { backgroundColor: colors.accentSoft },
                    ]}
                  >
                    <Text
                      style={[styles.inlineBtnText, { color: colors.accent }]}
                    >
                      Extend Time
                    </Text>
                  </Pressable>
                </View>
              ) : null}
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      {/* Top Header */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            Todos
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            {counts.active} active · {counts.withReminders} reminders armed
          </Text>
        </View>

        <Pressable
          onPress={handleOpenNew}
          style={({ pressed }) => [
            styles.newBtn,
            {
              backgroundColor: colors.accent,
              opacity: pressed ? 0.85 : 1,
            },
          ]}
        >
          <Ionicons name="add" size={18} color={colors.accentText} />
          <Text style={[styles.newBtnText, { color: colors.accentText }]}>
            New Todo
          </Text>
        </Pressable>
      </View>

      {/* Search Bar */}
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={setSearchQuery}
            placeholder="Search todos..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 ? (
            <Pressable onPress={() => setSearchQuery('')} hitSlop={8}>
              <Ionicons
                name="close-circle"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Filter Pills */}
      <View style={styles.filterRow}>
        {FILTERS.map((f) => {
          const active = filter === f.id;
          return (
            <Pressable
              key={f.id}
              onPress={() => setFilter(f.id)}
              style={[
                styles.filterChip,
                {
                  backgroundColor: active ? colors.accent : colors.surface,
                  borderColor: active ? colors.accent : colors.border,
                },
              ]}
            >
              <Text
                style={[
                  styles.filterText,
                  {
                    color: active ? colors.accentText : colors.textSecondary,
                  },
                ]}
              >
                {f.label}
              </Text>
            </Pressable>
          );
        })}
      </View>

      <FlatList
        data={todos}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderTodoCard}
        contentContainerStyle={[
          styles.listContent,
          todos.length === 0 && styles.emptyListContainer,
        ]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          isLoading ? undefined : (
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Ionicons
                  name={
                    searchQuery ? 'search-outline' : 'checkmark-done-outline'
                  }
                  size={34}
                  color={colors.accent}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {searchQuery
                  ? 'No matching todos'
                  : filter === 'completed'
                    ? 'No completed todos yet'
                    : 'All caught up'}
              </Text>
              <Text
                style={[styles.emptySubtitle, { color: colors.textSecondary }]}
              >
                {searchQuery
                  ? 'Try another search keyword.'
                  : 'Create a todo with a reminder — if unacknowledged, it escalates to an alarm.'}
              </Text>
            </View>
          )
        }
      />

      <TodoEditorSheet
        visible={editorVisible}
        todo={editingTodo}
        defaultEscalationDelaySec={defaultEscalationSec}
        onClose={() => {
          setEditorVisible(false);
          setEditingTodo(null);
        }}
        onSave={handleSaveTodo}
        onDelete={(target) => setTodoToDelete(target)}
      />

      <ExtendReminderSheet
        visible={extendTarget !== null}
        todo={extendTarget}
        onClose={() => setExtendTarget(null)}
        onSelectTime={(nextAt) => {
          if (extendTarget) {
            extendTodoReminder(extendTarget.id, nextAt);
            setExtendTarget(null);
          }
        }}
      />

      <ConfirmDeleteModal
        visible={todoToDelete !== null}
        noteTitle={todoToDelete?.title}
        itemType="Todo"
        colors={colors}
        onCancel={() => setTodoToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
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
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  newBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: 14,
  },
  newBtnText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  searchWrap: {
    paddingHorizontal: 20,
    marginBottom: 10,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 44,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  filterRow: {
    flexDirection: 'row',
    paddingHorizontal: 20,
    gap: 8,
    marginBottom: 12,
  },
  filterChip: {
    paddingHorizontal: 13,
    paddingVertical: 7,
    borderRadius: 12,
    borderWidth: 1,
  },
  filterText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 124,
    gap: 12,
  },
  emptyListContainer: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: 100,
  },
  card: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  tagStripe: {
    width: 5,
  },
  cardInner: {
    flex: 1,
    padding: 15,
  },
  cardTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
  },
  checkbox: {
    width: 24,
    height: 24,
    borderRadius: 8,
    borderWidth: 2,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  contentCol: {
    flex: 1,
    gap: 6,
  },
  titleRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: {
    flex: 1,
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 22,
  },
  cardDesc: {
    fontSize: 13.5,
    lineHeight: 19,
  },
  metaRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignItems: 'center',
    gap: 6,
    marginTop: 2,
  },
  priorityPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  priorityDot: {
    width: 7,
    height: 7,
    borderRadius: 4,
  },
  priorityText: {
    fontSize: 11,
    fontWeight: '700',
    textTransform: 'capitalize',
  },
  metaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  metaPillText: {
    fontSize: 11,
    fontWeight: '700',
  },
  inlineAlertActions: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 4,
  },
  inlineBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  inlineBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
