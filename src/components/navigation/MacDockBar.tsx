import React, { useEffect, useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { router, usePathname } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { GlassView, isLiquidGlassAvailable } from 'expo-glass-effect';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '@/context/AuthContext';
import { useAlarms } from '@/context/AlarmContext';
import { useReminderAlarm } from '@/context/ReminderAlarmContext';
import { useSync } from '@/context/SyncContext';
import { useTheme } from '@/context/ThemeContext';
import { getEnabledAlarmsCount } from '@/db/alarmsRepo';
import { createNote } from '@/db/notesRepo';
import { getTodoCounts } from '@/db/todosRepo';
import { emitOpenNewAlarm, emitOpenNewTodo } from '@/utils/dockActions';

interface DockTileProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  tileBg: string;
  iconColor?: string;
  active?: boolean;
  badgeCount?: number;
  onPress: () => void;
}

function DockTile({
  label,
  icon,
  tileBg,
  iconColor = '#FFFFFF',
  active = false,
  badgeCount = 0,
  onPress,
}: DockTileProps) {
  return (
    <Pressable
      onPress={onPress}
      accessibilityLabel={label}
      accessibilityRole="button"
      style={({ pressed }) => [
        styles.tileWrap,
        {
          transform: [
            { scale: pressed ? 0.9 : active ? 1.07 : 1 },
            { translateY: active ? -3 : 0 },
          ],
        },
      ]}
    >
      <View
        style={[
          styles.tileSquare,
          {
            backgroundColor: tileBg,
            borderColor: active
              ? 'rgba(255, 255, 255, 0.52)'
              : 'rgba(255, 255, 255, 0.20)',
          },
        ]}
      >
        <Ionicons name={icon} size={22} color={iconColor} />
        {badgeCount > 0 ? (
          <View style={styles.badge}>
            <Text style={styles.badgeText}>
              {badgeCount > 9 ? '9+' : badgeCount}
            </Text>
          </View>
        ) : null}
      </View>
      <View
        style={[
          styles.activeDot,
          { opacity: active ? 1 : 0 },
        ]}
      />
    </Pressable>
  );
}

export function MacDockBar() {
  const pathname = usePathname();
  const insets = useSafeAreaInsets();
  const db = useSQLiteContext();
  const { lockApp } = useAuth();
  const { colors, isDark, defaultFontFamily, defaultFontSize } = useTheme();
  const { todosVersion } = useReminderAlarm();
  const { alarmsVersion } = useAlarms();
  const { syncVersion } = useSync();

  const [reminderBadge, setReminderBadge] = useState(0);
  const [alarmBadge, setAlarmBadge] = useState(0);
  const [quickMenuOpen, setQuickMenuOpen] = useState(false);

  const isVisible =
    pathname === '/' ||
    pathname === '/todos' ||
    pathname === '/alarms' ||
    pathname === '/settings';

  useEffect(() => {
    if (!isVisible) return;
    getTodoCounts(db)
      .then((counts) => setReminderBadge(counts.withReminders))
      .catch(() => {});
    getEnabledAlarmsCount(db)
      .then(setAlarmBadge)
      .catch(() => {});
  }, [alarmsVersion, db, isVisible, pathname, todosVersion, syncVersion]);

  if (!isVisible) {
    return null;
  }

  const hapticTap = () => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
  };

  const handleNavigate = (target: '/' | '/todos' | '/alarms' | '/settings') => {
    hapticTap();
    if (pathname !== target) {
      router.navigate(target);
    }
  };

  const handleCreateNote = async () => {
    setQuickMenuOpen(false);
    hapticTap();
    const created = await createNote(db, {
      fontFamily: defaultFontFamily,
      fontSize: defaultFontSize,
    });
    router.push({
      pathname: '/note/[id]',
      params: { id: String(created.id) },
    });
  };

  const handleCreateTodo = () => {
    setQuickMenuOpen(false);
    hapticTap();
    if (pathname !== '/todos') {
      router.navigate('/todos');
      setTimeout(() => emitOpenNewTodo(), 80);
    } else {
      emitOpenNewTodo();
    }
  };

  const handleCreateAlarm = () => {
    setQuickMenuOpen(false);
    hapticTap();
    if (pathname !== '/alarms') {
      router.navigate('/alarms');
      setTimeout(() => emitOpenNewAlarm(), 80);
    } else {
      emitOpenNewAlarm();
    }
  };

  const handlePlusPress = () => {
    hapticTap();
    if (pathname === '/todos') {
      emitOpenNewTodo();
      return;
    }
    if (pathname === '/alarms') {
      emitOpenNewAlarm();
      return;
    }
    setQuickMenuOpen(true);
  };

  const useNativeGlass = Platform.OS === 'ios' && isLiquidGlassAvailable();

  const dockContent = (
    <View style={styles.dockInner}>
      <DockTile
        label="Notes"
        icon="document-text"
        tileBg="#0EA5E9"
        active={pathname === '/'}
        onPress={() => handleNavigate('/')}
      />
      <DockTile
        label="Todos"
        icon="checkmark-done"
        tileBg="#10B981"
        active={pathname === '/todos'}
        badgeCount={reminderBadge}
        onPress={() => handleNavigate('/todos')}
      />
      <DockTile
        label="Alarms"
        icon="alarm"
        tileBg="#F59E0B"
        active={pathname === '/alarms'}
        badgeCount={alarmBadge}
        onPress={() => handleNavigate('/alarms')}
      />
      <DockTile
        label="Settings"
        icon="settings-sharp"
        tileBg="#475569"
        active={pathname === '/settings'}
        onPress={() => handleNavigate('/settings')}
      />

      <View style={styles.divider} />

      <DockTile
        label={
          pathname === '/todos'
            ? 'New Todo'
            : pathname === '/alarms'
              ? 'New Alarm'
              : 'Quick Create'
        }
        icon="add"
        tileBg="#0D9488"
        onPress={handlePlusPress}
      />
      <DockTile
        label="Lock Vault"
        icon="lock-closed"
        tileBg="#334155"
        onPress={() => {
          hapticTap();
          lockApp();
        }}
      />
    </View>
  );

  return (
    <>
      <View
        pointerEvents="box-none"
        style={[
          styles.dockWrapper,
          {
            bottom: Math.max(insets.bottom, 10) + 6,
          },
        ]}
      >
        {useNativeGlass ? (
          <GlassView
            glassEffectStyle="regular"
            style={[
              styles.dockPill,
              styles.glassPill,
              {
                backgroundColor: isDark
                  ? 'rgba(18, 28, 25, 0.55)'
                  : 'rgba(20, 32, 29, 0.72)',
              },
            ]}
          >
            {dockContent}
          </GlassView>
        ) : (
          <View
            style={[
              styles.dockPill,
              {
                backgroundColor: isDark
                  ? 'rgba(19, 30, 27, 0.92)'
                  : 'rgba(17, 30, 27, 0.88)',
                borderColor: 'rgba(255, 255, 255, 0.16)',
                shadowColor: '#000000',
              },
            ]}
          >
            {dockContent}
          </View>
        )}
      </View>

      {/* Bottom Sheet Quick Create Menu */}
      <Modal
        visible={quickMenuOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setQuickMenuOpen(false)}
      >
        <View style={styles.sheetBackdrop}>
          <Pressable
            style={styles.sheetDismiss}
            onPress={() => setQuickMenuOpen(false)}
          />
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                paddingBottom: Math.max(insets.bottom, 20),
              },
            ]}
          >
            <View
              style={[styles.sheetHandle, { backgroundColor: colors.border }]}
            />
            <Text style={[styles.sheetTitle, { color: colors.text }]}>
              Create New
            </Text>

            <Pressable
              onPress={handleCreateAlarm}
              style={({ pressed }) => [
                styles.sheetOption,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View
                style={[styles.sheetIconTile, { backgroundColor: '#F59E0B' }]}
              >
                <Ionicons name="alarm" size={22} color="#FFFFFF" />
              </View>
              <View style={styles.sheetOptionText}>
                <Text style={[styles.sheetOptionTitle, { color: colors.text }]}>
                  New Alarm
                </Text>
                <Text
                  style={[
                    styles.sheetOptionSub,
                    { color: colors.textSecondary },
                  ]}
                >
                  Recurring or critical puzzle alarm with custom sound
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>

            <Pressable
              onPress={handleCreateTodo}
              style={({ pressed }) => [
                styles.sheetOption,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View
                style={[styles.sheetIconTile, { backgroundColor: '#10B981' }]}
              >
                <Ionicons name="alarm-outline" size={22} color="#FFFFFF" />
              </View>
              <View style={styles.sheetOptionText}>
                <Text style={[styles.sheetOptionTitle, { color: colors.text }]}>
                  New Todo with Reminder
                </Text>
                <Text
                  style={[
                    styles.sheetOptionSub,
                    { color: colors.textSecondary },
                  ]}
                >
                  In-app alert that escalates to an alarm if unacknowledged
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>

            <Pressable
              onPress={handleCreateNote}
              style={({ pressed }) => [
                styles.sheetOption,
                {
                  backgroundColor: colors.surfaceSecondary,
                  borderColor: colors.border,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View
                style={[styles.sheetIconTile, { backgroundColor: '#0EA5E9' }]}
              >
                <Ionicons
                  name="document-text-outline"
                  size={22}
                  color="#FFFFFF"
                />
              </View>
              <View style={styles.sheetOptionText}>
                <Text style={[styles.sheetOptionTitle, { color: colors.text }]}>
                  New Rich Note
                </Text>
                <Text
                  style={[
                    styles.sheetOptionSub,
                    { color: colors.textSecondary },
                  ]}
                >
                  Create a formatted note with checklists, images, or voice
                </Text>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color={colors.textMuted}
              />
            </Pressable>
          </View>
        </View>
      </Modal>
    </>
  );
}

const styles = StyleSheet.create({
  dockWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
    zIndex: 50,
  },
  dockPill: {
    borderRadius: 26,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 6,
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.32,
    shadowRadius: 20,
    elevation: 16,
  },
  glassPill: {
    borderColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  dockInner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  tileWrap: {
    alignItems: 'center',
    gap: 4,
  },
  tileSquare: {
    width: 44,
    height: 44,
    borderRadius: 13,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.25,
    shadowRadius: 5,
    elevation: 4,
  },
  activeDot: {
    width: 4.5,
    height: 4.5,
    borderRadius: 2.5,
    backgroundColor: '#FFFFFF',
  },
  divider: {
    width: 1,
    height: 34,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    marginHorizontal: 2,
    marginBottom: 7,
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 17,
    height: 17,
    borderRadius: 9,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: '#111E1B',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 3,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 9.5,
    fontWeight: '800',
  },
  sheetBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.42)',
    justifyContent: 'flex-end',
  },
  sheetDismiss: {
    flex: 1,
  },
  sheetCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderWidth: 1,
    borderBottomWidth: 0,
    paddingHorizontal: 20,
    paddingTop: 10,
    gap: 12,
  },
  sheetHandle: {
    width: 40,
    height: 4,
    borderRadius: 99,
    alignSelf: 'center',
    marginBottom: 4,
  },
  sheetTitle: {
    fontSize: 19,
    fontWeight: '800',
    marginBottom: 2,
  },
  sheetOption: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
  },
  sheetIconTile: {
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetOptionText: {
    flex: 1,
    gap: 2,
  },
  sheetOptionTitle: {
    fontSize: 15.5,
    fontWeight: '700',
  },
  sheetOptionSub: {
    fontSize: 12.5,
    lineHeight: 17,
  },
});
