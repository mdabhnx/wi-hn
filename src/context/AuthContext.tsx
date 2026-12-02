import React, {
  createContext,
  use,
  useCallback,
  useMemo,
  useState,
  type PropsWithChildren,
} from 'react';
import { useSQLiteContext } from 'expo-sqlite';
import { updatePasscode, verifyPasscode } from '@/db/settingsRepo';

interface AuthContextValue {
  isUnlocked: boolean;
  unlockWithPin: (pin: string) => Promise<boolean>;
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
  const [isUnlocked, setIsUnlocked] = useState(false);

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

  const lockApp = useCallback(() => {
    setIsUnlocked(false);
  }, []);

  const changePasscode = useCallback(
    async (currentPin: string, newPin: string) => {
      const validCurrent = await verifyPasscode(db, currentPin);
      if (!validCurrent) {
        return { ok: false, error: 'Current passcode is incorrect.' };
      }
      if (!/^\d{6}$/.test(newPin)) {
        return { ok: false, error: 'New passcode must be exactly 6 digits.' };
      }
      await updatePasscode(db, newPin);
      return { ok: true };
    },
    [db]
  );

  const value = useMemo<AuthContextValue>(
    () => ({
      isUnlocked,
      unlockWithPin,
      lockApp,
      changePasscode,
    }),
    [isUnlocked, unlockWithPin, lockApp, changePasscode]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
