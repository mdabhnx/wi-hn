import React, {
  createContext,
  use,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import type { Session, User } from '@supabase/supabase-js';
import { getSupabaseClient } from '@/lib/supabase';
import { getAllSyncedNotes } from '@/db/notesRepo';
import {
  getPasscodeState,
  getSetting,
  markPasscodePrompted,
  saveInitialPasscode,
  setPasscodeEnabled,
  setSetting,
  updatePasscode,
  verifyPasscode,
} from '@/db/settingsRepo';
import { deleteAudioFileSafely } from '@/utils/audioFiles';

interface AuthContextValue {
  isAuthReady: boolean;
  session: Session | null;
  user: User | null;
  isUnlocked: boolean;
  hasPasscode: boolean;
  isPasscodeEnabled: boolean;
  wasPasscodePrompted: boolean;
  needsPasscodeSetup: boolean;
  signInWithEmail: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string }>;
  signUpWithEmail: (
    email: string,
    password: string
  ) => Promise<{ ok: boolean; error?: string; needsEmailConfirm?: boolean }>;
  signOut: () => Promise<void>;
  unlockWithPin: (pin: string) => Promise<boolean>;
  setInitialPasscode: (
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
  skipPasscodeSetup: () => Promise<void>;
  togglePasscodeEnabled: (enabled: boolean) => Promise<void>;
  lockApp: () => void;
  changePasscode: (
    currentPin: string,
    newPin: string
  ) => Promise<{ ok: boolean; error?: string }>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function useAuth(): AuthContextValue {
  const ctx = use(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return ctx;
}

export function AuthProvider({ children }: PropsWithChildren) {
  const db = useSQLiteContext();
  const [isAuthReady, setIsAuthReady] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [isUnlocked, setIsUnlocked] = useState(false);
  const [hasPasscode, setHasPasscode] = useState(false);
  const [isPasscodeEnabled, setIsPasscodeEnabled] = useState(false);
  const [wasPasscodePrompted, setWasPasscodePrompted] = useState(false);

  const refreshPasscodeState = useCallback(async () => {
    const state = await getPasscodeState(db);
    setHasPasscode(state.hasPasscode);
    setIsPasscodeEnabled(state.isEnabled);
    setWasPasscodePrompted(state.wasPrompted);
    return state;
  }, [db]);

  const handleAccountSwitchIfNeeded = useCallback(
    async (newUserId: string) => {
      const previousUserId = await getSetting(db, 'last_user_id');
      if (previousUserId && previousUserId !== newUserId) {
        const oldNotes = await getAllSyncedNotes(db);
        for (const note of oldNotes) {
          for (const block of note.blocks) {
            if (block.type === 'image' && block.imageUri) {
              deleteAudioFileSafely(block.imageUri);
            }
            if (block.type === 'audio' && block.audioUri) {
              deleteAudioFileSafely(block.audioUri);
            }
          }
        }
        await db.execAsync(`
          DELETE FROM notes;
          DELETE FROM todos;
        `);
        await setSetting(db, 'settings_updated_at', '0');
        await setSetting(db, 'last_sync_at', '');
        await setSetting(db, 'passcode_enabled', '0');
        await setSetting(db, 'passcode_prompted', '0');
        await db.runAsync('DELETE FROM app_settings WHERE key = ?', 'passcode');
      }
      await setSetting(db, 'last_user_id', newUserId);
      return refreshPasscodeState();
    },
    [db, refreshPasscodeState]
  );

  useEffect(() => {
    let active = true;
    const supabase = getSupabaseClient();

    (async () => {
      try {
        const pinState = await refreshPasscodeState();
        if (!supabase) {
          if (active) {
            setSession(null);
            setIsUnlocked(!pinState.isEnabled);
          }
          return;
        }

        const { data } = await supabase.auth.getSession();
        if (!active) return;

        const currentSession = data.session ?? null;
        setSession(currentSession);

        if (currentSession?.user) {
          await setSetting(db, 'last_user_id', currentSession.user.id);
          // If user already signed in and disabled/skipped PIN, allow straight in;
          // if PIN is enabled, stay locked until PIN (or email/password) unlocks.
          setIsUnlocked(pinState.wasPrompted && !pinState.isEnabled);
        } else {
          setIsUnlocked(false);
        }
      } finally {
        if (active) {
          setIsAuthReady(true);
        }
      }
    })();

    if (!supabase) {
      return () => {
        active = false;
      };
    }

    const { data: authListener } = supabase.auth.onAuthStateChange(
      (_event, nextSession) => {
        if (!active) return;
        setSession(nextSession ?? null);
        if (!nextSession) {
          setIsUnlocked(false);
        }
      }
    );

    return () => {
      active = false;
      authListener.subscription.unsubscribe();
    };
  }, [db, refreshPasscodeState]);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return { ok: false, error: 'Supabase is not configured.' };
      }
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !password) {
        return { ok: false, error: 'Enter your email and password.' };
      }

      const { data, error } = await supabase.auth.signInWithPassword({
        email: trimmedEmail,
        password,
      });

      if (error || !data.session?.user) {
        return { ok: false, error: error?.message ?? 'Sign in failed.' };
      }

      const pinState = await handleAccountSwitchIfNeeded(data.session.user.id);
      setSession(data.session);
      setIsUnlocked(pinState.wasPrompted);
      return { ok: true };
    },
    [handleAccountSwitchIfNeeded]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string) => {
      const supabase = getSupabaseClient();
      if (!supabase) {
        return { ok: false, error: 'Supabase is not configured.' };
      }
      const trimmedEmail = email.trim();
      if (!trimmedEmail || !password) {
        return { ok: false, error: 'Enter your email and password.' };
      }
      if (password.length < 6) {
        return { ok: false, error: 'Password must be at least 6 characters.' };
      }

      const { data, error } = await supabase.auth.signUp({
        email: trimmedEmail,
        password,
      });

      if (error) {
        return { ok: false, error: error.message };
      }

      if (!data.session?.user) {
        return {
          ok: true,
          needsEmailConfirm: true,
        };
      }

      const pinState = await handleAccountSwitchIfNeeded(data.session.user.id);
      setSession(data.session);
      setIsUnlocked(pinState.wasPrompted);
      return { ok: true, needsEmailConfirm: false };
    },
    [handleAccountSwitchIfNeeded]
  );

  const signOut = useCallback(async () => {
    const supabase = getSupabaseClient();
    if (supabase) {
      await supabase.auth.signOut().catch(() => {});
    }
    setSession(null);
    setIsUnlocked(false);
  }, []);

  const unlockWithPin = useCallback(
    async (pin: string) => {
      const valid = await verifyPasscode(db, pin);
      if (valid) {
        setIsUnlocked(true);
      }
      return valid;
    },
    [db]
  );

  const setInitialPasscode = useCallback(
    async (newPin: string) => {
      if (!/^\d{6}$/.test(newPin)) {
        return { ok: false, error: 'Passcode must be exactly 6 digits.' };
      }
      await saveInitialPasscode(db, newPin);
      await refreshPasscodeState();
      setIsUnlocked(true);
      return { ok: true };
    },
    [db, refreshPasscodeState]
  );

  const skipPasscodeSetup = useCallback(async () => {
    await markPasscodePrompted(db);
    await refreshPasscodeState();
    setIsUnlocked(true);
  }, [db, refreshPasscodeState]);

  const togglePasscodeEnabled = useCallback(
    async (enabled: boolean) => {
      await setPasscodeEnabled(db, enabled);
      await refreshPasscodeState();
    },
    [db, refreshPasscodeState]
  );

  const lockApp = useCallback(() => {
    setIsUnlocked(false);
  }, []);

  const changePasscode = useCallback(
    async (currentPin: string, newPin: string) => {
      if (hasPasscode) {
        const validCurrent = await verifyPasscode(db, currentPin);
        if (!validCurrent) {
          return { ok: false, error: 'Current passcode is incorrect.' };
        }
      }
      if (!/^\d{6}$/.test(newPin)) {
        return { ok: false, error: 'New passcode must be exactly 6 digits.' };
      }
      await updatePasscode(db, newPin);
      await refreshPasscodeState();
      return { ok: true };
    },
    [db, hasPasscode, refreshPasscodeState]
  );

  const needsPasscodeSetup = Boolean(session) && !wasPasscodePrompted;

  const value = useMemo<AuthContextValue>(
    () => ({
      isAuthReady,
      session,
      user: session?.user ?? null,
      isUnlocked,
      hasPasscode,
      isPasscodeEnabled,
      wasPasscodePrompted,
      needsPasscodeSetup,
      signInWithEmail,
      signUpWithEmail,
      signOut,
      unlockWithPin,
      setInitialPasscode,
      skipPasscodeSetup,
      togglePasscodeEnabled,
      lockApp,
      changePasscode,
    }),
    [
      isAuthReady,
      session,
      isUnlocked,
      hasPasscode,
      isPasscodeEnabled,
      wasPasscodePrompted,
      needsPasscodeSetup,
      signInWithEmail,
      signUpWithEmail,
      signOut,
      unlockWithPin,
      setInitialPasscode,
      skipPasscodeSetup,
      togglePasscodeEnabled,
      lockApp,
      changePasscode,
    ]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
