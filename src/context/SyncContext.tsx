import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PropsWithChildren,
} from 'react';
import { AppState, Platform } from 'react-native';
import { useSQLiteContext } from 'expo-sqlite';
import { useAuth } from '@/context/AuthContext';
import { useReminderAlarm } from '@/context/ReminderAlarmContext';
import { useTheme } from '@/context/ThemeContext';
import { getLastSyncAt, getPendingSyncCount } from '@/db/settingsRepo';
import { runFullSync, type SyncRunResult } from '@/services/syncService';
import { subscribeLocalDataChanged } from '@/utils/syncEvents';

interface SyncContextValue {
  isSyncing: boolean;
  lastSyncedAt: number | null;
  pendingCount: number;
  syncError: string | null;
  syncVersion: number;
  syncNow: () => Promise<SyncRunResult | null>;
}

const SyncContext = createContext<SyncContextValue | null>(null);

export function useSync(): SyncContextValue {
  const ctx = use(SyncContext);
  if (!ctx) {
    throw new Error('useSync must be used within a SyncProvider');
  }
  return ctx;
}

export function SyncProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const { user, isUnlocked } = useAuth();
  const { reloadThemeFromDb } = useTheme();
  const { refreshReminders } = useReminderAlarm();

  const [isSyncing, setIsSyncing] = useState(false);
  const [lastSyncedAt, setLastSyncedAt] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState(0);
  const [syncError, setSyncError] = useState<string | null>(null);
  const [syncVersion, setSyncVersion] = useState(0);

  const inFlightRef = useRef<Promise<SyncRunResult | null> | null>(null);
  const rerunRequestedRef = useRef(false);
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    let active = true;
    Promise.all([getLastSyncAt(db), getPendingSyncCount(db)])
      .then(([lastAt, pending]) => {
        if (!active) return;
        setLastSyncedAt(lastAt);
        setPendingCount(pending);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [db, user?.id]);

  const syncNow = useCallback(async (): Promise<SyncRunResult | null> => {
    if (!user?.id) {
      const [lastAt, pending] = await Promise.all([
        getLastSyncAt(db),
        getPendingSyncCount(db),
      ]);
      setLastSyncedAt(lastAt);
      setPendingCount(pending);
      return null;
    }

    if (inFlightRef.current) {
      rerunRequestedRef.current = true;
      return inFlightRef.current;
    }

    const execute = (async () => {
      setIsSyncing(true);
      try {
        const result = await runFullSync(db, user.id);
        if (result.ok) {
          setSyncError(null);
          setLastSyncedAt(result.syncedAt);
          if (result.settingsUpdated) {
            await reloadThemeFromDb();
          }
          if (result.pulledCount > 0) {
            await refreshReminders();
            setSyncVersion((v) => v + 1);
          }
        } else if (result.error) {
          setSyncError(result.error);
        }
        const pending = await getPendingSyncCount(db);
        setPendingCount(pending);
        return result;
      } finally {
        setIsSyncing(false);
        inFlightRef.current = null;
        if (rerunRequestedRef.current) {
          rerunRequestedRef.current = false;
          setTimeout(() => {
            syncNow().catch(() => {});
          }, 300);
        }
      }
    })();

    inFlightRef.current = execute;
    return execute;
  }, [db, refreshReminders, reloadThemeFromDb, user?.id]);

  // Initial sync when signed in or unlocked
  useEffect(() => {
    if (!user?.id || !isUnlocked) return;
    syncNow().catch(() => {});
  }, [isUnlocked, syncNow, user?.id]);

  // Sync on local writes (debounced)
  useEffect(() => {
    return subscribeLocalDataChanged(() => {
      getPendingSyncCount(db)
        .then(setPendingCount)
        .catch(() => {});

      if (!user?.id) return;
      if (debounceTimerRef.current) {
        clearTimeout(debounceTimerRef.current);
      }
      debounceTimerRef.current = setTimeout(() => {
        syncNow().catch(() => {});
      }, 1200);
    });
  }, [db, syncNow, user?.id]);

  // Sync when app returns to foreground
  useEffect(() => {
    if (Platform.OS === 'web') return;
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && user?.id && isUnlocked) {
        syncNow().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [isUnlocked, syncNow, user?.id]);

  const value = useMemo<SyncContextValue>(
    () => ({
      isSyncing,
      lastSyncedAt,
      pendingCount,
      syncError,
      syncVersion,
      syncNow,
    }),
    [isSyncing, lastSyncedAt, pendingCount, syncError, syncVersion, syncNow]
  );

  return <SyncContext.Provider value={value}>{children}</SyncContext.Provider>;
}
