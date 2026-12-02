import React, { useCallback, useRef, useState } from 'react';
import {
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';

const PIN_LENGTH = 6;

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'backspace'],
] as const;

export default function LockScreen() {
  const { unlockWithPin } = useAuth();
  const { colors } = useTheme();
  const [pin, setPin] = useState('');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [shakeAnim] = useState(() => new Animated.Value(0));
  const shakeAnimRef = useRef(shakeAnim);

  const triggerShake = useCallback(() => {
    const anim = shakeAnimRef.current;
    anim.setValue(0);
    Animated.sequence([
      Animated.timing(anim, { toValue: 12, duration: 55, useNativeDriver: true }),
      Animated.timing(anim, { toValue: -12, duration: 55, useNativeDriver: true }),
      Animated.timing(anim, { toValue: 9, duration: 55, useNativeDriver: true }),
      Animated.timing(anim, { toValue: -9, duration: 55, useNativeDriver: true }),
      Animated.timing(anim, { toValue: 0, duration: 55, useNativeDriver: true }),
    ]).start();
  }, []);

  const submitPin = useCallback(
    async (candidate: string) => {
      setIsVerifying(true);
      try {
        const ok = await unlockWithPin(candidate);
        if (ok) {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }
          setPin('');
          setErrorMsg(null);
        } else {
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
          }
          triggerShake();
          setErrorMsg('Incorrect passcode. Please try again.');
          setTimeout(() => {
            setPin('');
          }, 260);
        }
      } finally {
        setIsVerifying(false);
      }
    },
    [triggerShake, unlockWithPin]
  );

  const handleKeyPress = (key: string) => {
    if (isVerifying) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }

    if (key === 'clear') {
      setPin('');
      setErrorMsg(null);
      return;
    }

    if (key === 'backspace') {
      setPin((prev) => prev.slice(0, -1));
      setErrorMsg(null);
      return;
    }

    if (pin.length < PIN_LENGTH) {
      const nextPin = pin + key;
      setErrorMsg(null);
      setPin(nextPin);
      if (nextPin.length === PIN_LENGTH) {
        submitPin(nextPin);
      }
    }
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      <View style={styles.container}>
        <View style={styles.headerBlock}>
          <View
            style={[
              styles.lockBadge,
              {
                backgroundColor: colors.accentSoft,
                borderColor: colors.border,
              },
            ]}
          >
            <Ionicons name="lock-closed" size={28} color={colors.accent} />
          </View>
          <Text style={[styles.appName, { color: colors.text }]}>
            Wihn Notes
          </Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            Enter your 6-digit passcode to unlock
          </Text>
        </View>

        <View style={styles.dotsSection}>
          <Animated.View
            style={[
              styles.dotsRow,
              { transform: [{ translateX: shakeAnim }] },
            ]}
          >
            {Array.from({ length: PIN_LENGTH }).map((_, index) => {
              const filled = index < pin.length;
              return (
                <View
                  key={index}
                  style={[
                    styles.dot,
                    {
                      backgroundColor: filled ? colors.accent : 'transparent',
                      borderColor: errorMsg
                        ? colors.danger
                        : filled
                          ? colors.accent
                          : colors.border,
                    },
                  ]}
                />
              );
            })}
          </Animated.View>

          <View style={styles.errorContainer}>
            {errorMsg ? (
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {errorMsg}
              </Text>
            ) : (
              <Text style={[styles.hintText, { color: colors.textMuted }]}>
                Protected locally on your device
              </Text>
            )}
          </View>
        </View>

        <View style={styles.keypad}>
          {KEYPAD_ROWS.map((row, rowIndex) => (
            <View key={rowIndex} style={styles.keypadRow}>
              {row.map((key) => {
                const isAction = key === 'clear' || key === 'backspace';
                return (
                  <Pressable
                    key={key}
                    onPress={() => handleKeyPress(key)}
                    accessibilityRole="button"
                    accessibilityLabel={
                      key === 'clear'
                        ? 'Clear passcode'
                        : key === 'backspace'
                          ? 'Delete digit'
                          : `Digit ${key}`
                    }
                    style={({ pressed }) => [
                      styles.keyButton,
                      isAction
                        ? styles.actionKey
                        : {
                            backgroundColor: pressed
                              ? colors.surfaceSecondary
                              : colors.surface,
                            borderColor: colors.border,
                            shadowColor: colors.shadowColor,
                          },
                      pressed && { transform: [{ scale: 0.95 }] },
                    ]}
                  >
                    {key === 'backspace' ? (
                      <Ionicons
                        name="backspace-outline"
                        size={26}
                        color={colors.textSecondary}
                      />
                    ) : key === 'clear' ? (
                      <Text
                        style={[
                          styles.clearLabel,
                          { color: colors.textSecondary },
                        ]}
                      >
                        Clear
                      </Text>
                    ) : (
                      <Text style={[styles.digitText, { color: colors.text }]}>
                        {key}
                      </Text>
                    )}
                  </Pressable>
                );
              })}
            </View>
          ))}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingVertical: 32,
  },
  headerBlock: {
    alignItems: 'center',
    marginTop: 12,
  },
  lockBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 18,
  },
  appName: {
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
  },
  subtitle: {
    fontSize: 15,
    fontWeight: '400',
  },
  dotsSection: {
    alignItems: 'center',
    gap: 14,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 16,
  },
  dot: {
    width: 16,
    height: 16,
    borderRadius: 8,
    borderWidth: 2,
  },
  errorContainer: {
    minHeight: 22,
    justifyContent: 'center',
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  hintText: {
    fontSize: 13,
  },
  keypad: {
    width: '100%',
    maxWidth: 320,
    gap: 14,
    marginBottom: 8,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 18,
  },
  keyButton: {
    flex: 1,
    aspectRatio: 1.15,
    maxHeight: 74,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  actionKey: {
    borderWidth: 0,
    backgroundColor: 'transparent',
    shadowOpacity: 0,
    elevation: 0,
  },
  digitText: {
    fontSize: 28,
    fontWeight: '500',
  },
  clearLabel: {
    fontSize: 15,
    fontWeight: '600',
  },
});
