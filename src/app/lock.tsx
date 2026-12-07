import React, { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Animated,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import { isSupabaseConfigured } from '@/lib/supabase';

const PIN_LENGTH = 6;

const KEYPAD_ROWS = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'backspace'],
] as const;

export default function LockScreen() {
  const {
    session,
    user,
    isPasscodeEnabled,
    needsPasscodeSetup,
    signInWithEmail,
    signUpWithEmail,
    unlockWithPin,
    setInitialPasscode,
    skipPasscodeSetup,
  } = useAuth();
  const { colors } = useTheme();

  const [manualEmailMode, setManualEmailMode] = useState(false);
  const [authTab, setAuthTab] = useState<'signin' | 'signup'>('signin');
  const [emailInput, setEmailInput] = useState<string | null>(null);
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [authBusy, setAuthBusy] = useState(false);
  const [authMessage, setAuthMessage] = useState<{
    type: 'error' | 'info';
    text: string;
  } | null>(null);

  const [pin, setPin] = useState('');
  const [setupFirstPin, setSetupFirstPin] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isVerifying, setIsVerifying] = useState(false);
  const [shakeAnim] = useState(() => new Animated.Value(0));
  const shakeAnimRef = useRef(shakeAnim);

  const email = emailInput ?? user?.email ?? '';

  const activeMode: 'email' | 'setup-pin' | 'pin' = !session
    ? 'email'
    : needsPasscodeSetup
      ? 'setup-pin'
      : manualEmailMode || !isPasscodeEnabled
        ? 'email'
        : 'pin';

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

  const handleEmailSubmit = async () => {
    if (authBusy) return;
    setAuthMessage(null);
    setAuthBusy(true);
    try {
      if (authTab === 'signin') {
        const res = await signInWithEmail(email, password);
        if (!res.ok) {
          setAuthMessage({
            type: 'error',
            text: res.error ?? 'Unable to sign in.',
          });
          return;
        }
        setPassword('');
        setManualEmailMode(false);
      } else {
        const res = await signUpWithEmail(email, password);
        if (!res.ok) {
          setAuthMessage({
            type: 'error',
            text: res.error ?? 'Unable to create account.',
          });
          return;
        }
        if (res.needsEmailConfirm) {
          setAuthMessage({
            type: 'info',
            text: 'Account created! Check your email to confirm, then sign in.',
          });
          setAuthTab('signin');
          return;
        }
        setPassword('');
        setManualEmailMode(false);
      }
      if (Platform.OS !== 'web') {
        Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      }
    } finally {
      setAuthBusy(false);
    }
  };

  const submitPin = useCallback(
    async (candidate: string) => {
      setIsVerifying(true);
      try {
        if (activeMode === 'setup-pin') {
          if (!setupFirstPin) {
            setSetupFirstPin(candidate);
            setPin('');
            setErrorMsg(null);
            return;
          }
          if (candidate !== setupFirstPin) {
            if (Platform.OS !== 'web') {
              Haptics.notificationAsync(Haptics.NotificationFeedbackType.Error).catch(() => {});
            }
            triggerShake();
            setErrorMsg('Passcodes did not match. Try again.');
            setSetupFirstPin(null);
            setTimeout(() => setPin(''), 260);
            return;
          }
          const res = await setInitialPasscode(candidate);
          if (!res.ok) {
            setErrorMsg(res.error ?? 'Unable to save passcode.');
            setSetupFirstPin(null);
            setPin('');
            return;
          }
          if (Platform.OS !== 'web') {
            Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
          }
          setPin('');
          setSetupFirstPin(null);
          return;
        }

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
    [
      activeMode,
      setInitialPasscode,
      setupFirstPin,
      triggerShake,
      unlockWithPin,
    ]
  );

  const handleKeyPress = (key: string) => {
    if (isVerifying) return;
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }

    if (key === 'clear') {
      setPin('');
      setErrorMsg(null);
      if (activeMode === 'setup-pin') {
        setSetupFirstPin(null);
      }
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

  if (activeMode === 'email') {
    const configured = isSupabaseConfigured();
    return (
      <SafeAreaView
        style={[styles.safe, { backgroundColor: colors.background }]}
        edges={['top', 'bottom']}
      >
        <KeyboardAvoidingView
          style={styles.safe}
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        >
          <ScrollView
            contentContainerStyle={styles.emailScroll}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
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
                <Ionicons name="cloud-done-outline" size={28} color={colors.accent} />
              </View>
              <Text style={[styles.appName, { color: colors.text }]}>WI@HN</Text>
              <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
                {session
                  ? 'Verify with your email & password to unlock'
                  : 'Sign in to sync your notes, media & todos'}
              </Text>
            </View>

            {!configured ? (
              <View
                style={[
                  styles.alertBox,
                  {
                    backgroundColor: colors.dangerSoft,
                    borderColor: colors.danger,
                  },
                ]}
              >
                <Text style={[styles.alertText, { color: colors.danger }]}>
                  Missing EXPO_PUBLIC_SUPABASE_URL or key in .env.local. Restart Metro
                  after setting them.
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.authCard,
                {
                  backgroundColor: colors.surface,
                  borderColor: colors.border,
                },
              ]}
            >
              <View
                style={[
                  styles.segmentWrap,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    borderColor: colors.border,
                  },
                ]}
              >
                {(['signin', 'signup'] as const).map((tab) => {
                  const selected = authTab === tab;
                  return (
                    <Pressable
                      key={tab}
                      onPress={() => {
                        setAuthTab(tab);
                        setAuthMessage(null);
                      }}
                      style={[
                        styles.segmentBtn,
                        selected && { backgroundColor: colors.accent },
                      ]}
                    >
                      <Text
                        style={[
                          styles.segmentText,
                          {
                            color: selected ? colors.accentText : colors.textSecondary,
                          },
                        ]}
                      >
                        {tab === 'signin' ? 'Sign In' : 'Create Account'}
                      </Text>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Email
                </Text>
                <TextInput
                  value={email}
                  onChangeText={setEmailInput}
                  placeholder="you@example.com"
                  placeholderTextColor={colors.textMuted}
                  keyboardType="email-address"
                  autoCapitalize="none"
                  autoCorrect={false}
                  autoComplete="email"
                  style={[
                    styles.textInput,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                      color: colors.text,
                    },
                    Platform.OS === 'web' &&
                      ({ outlineWidth: 0 } as unknown as TextStyle),
                  ]}
                />
              </View>

              <View style={styles.fieldGroup}>
                <Text style={[styles.fieldLabel, { color: colors.textSecondary }]}>
                  Password
                </Text>
                <View
                  style={[
                    styles.passwordWrap,
                    {
                      backgroundColor: colors.surfaceSecondary,
                      borderColor: colors.border,
                    },
                  ]}
                >
                  <TextInput
                    value={password}
                    onChangeText={setPassword}
                    placeholder="At least 6 characters"
                    placeholderTextColor={colors.textMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    autoComplete="password"
                    onSubmitEditing={handleEmailSubmit}
                    style={[
                      styles.passwordInput,
                      { color: colors.text },
                      Platform.OS === 'web' &&
                        ({ outlineWidth: 0 } as unknown as TextStyle),
                    ]}
                  />
                  <Pressable
                    onPress={() => setShowPassword((v) => !v)}
                    hitSlop={8}
                    accessibilityLabel={showPassword ? 'Hide password' : 'Show password'}
                  >
                    <Ionicons
                      name={showPassword ? 'eye-off-outline' : 'eye-outline'}
                      size={20}
                      color={colors.textSecondary}
                    />
                  </Pressable>
                </View>
              </View>

              {authMessage ? (
                <View
                  style={[
                    styles.alertBox,
                    {
                      backgroundColor:
                        authMessage.type === 'error'
                          ? colors.dangerSoft
                          : colors.accentSoft,
                      borderColor:
                        authMessage.type === 'error'
                          ? colors.danger
                          : colors.accent,
                    },
                  ]}
                >
                  <Text
                    style={[
                      styles.alertText,
                      {
                        color:
                          authMessage.type === 'error'
                            ? colors.danger
                            : colors.accent,
                      },
                    ]}
                  >
                    {authMessage.text}
                  </Text>
                </View>
              ) : null}

              <Pressable
                onPress={handleEmailSubmit}
                disabled={authBusy || !configured}
                style={({ pressed }) => [
                  styles.submitBtn,
                  {
                    backgroundColor: colors.accent,
                    opacity: authBusy || !configured ? 0.6 : pressed ? 0.88 : 1,
                  },
                ]}
              >
                {authBusy ? (
                  <ActivityIndicator size="small" color={colors.accentText} />
                ) : (
                  <Text style={[styles.submitBtnText, { color: colors.accentText }]}>
                    {authTab === 'signin' ? 'Sign In' : 'Create Account'}
                  </Text>
                )}
              </Pressable>
            </View>

            {session && isPasscodeEnabled ? (
              <Pressable
                onPress={() => setManualEmailMode(false)}
                style={styles.switchLinkBtn}
              >
                <Ionicons name="keypad-outline" size={16} color={colors.accent} />
                <Text style={[styles.switchLinkText, { color: colors.accent }]}>
                  Unlock with 6-Digit Passcode
                </Text>
              </Pressable>
            ) : null}
          </ScrollView>
        </KeyboardAvoidingView>
      </SafeAreaView>
    );
  }

  const isSetup = activeMode === 'setup-pin';
  const titleText = isSetup
    ? setupFirstPin
      ? 'Confirm 6-Digit Passcode'
      : 'Set 6-Digit Passcode'
    : 'WI@HN';
  const subtitleText = isSetup
    ? setupFirstPin
      ? 'Re-enter your passcode to confirm'
      : 'Use this passcode for fast offline unlock'
    : 'Enter your 6-digit passcode to unlock';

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
            <Ionicons
              name={isSetup ? 'shield-checkmark-outline' : 'lock-closed'}
              size={28}
              color={colors.accent}
            />
          </View>
          <Text style={[styles.appName, { color: colors.text }]}>{titleText}</Text>
          <Text style={[styles.subtitle, { color: colors.textSecondary }]}>
            {subtitleText}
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
                {user?.email ? `Signed in as ${user.email}` : 'Protected on your device'}
              </Text>
            )}
          </View>
        </View>

        <View style={styles.keypadSection}>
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

          {isSetup ? (
            <Pressable onPress={skipPasscodeSetup} style={styles.switchLinkBtn}>
              <Text style={[styles.switchLinkText, { color: colors.textSecondary }]}>
                Skip for now (use Email & Password only)
              </Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => setManualEmailMode(true)}
              style={styles.switchLinkBtn}
            >
              <Ionicons name="mail-outline" size={16} color={colors.accent} />
              <Text style={[styles.switchLinkText, { color: colors.accent }]}>
                Use Email & Password
              </Text>
            </Pressable>
          )}
        </View>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  emailScroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
    paddingVertical: 32,
  },
  container: {
    flex: 1,
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 28,
    paddingVertical: 24,
  },
  headerBlock: {
    alignItems: 'center',
    marginTop: 8,
  },
  lockBadge: {
    width: 68,
    height: 68,
    borderRadius: 22,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  appName: {
    fontSize: 26,
    fontWeight: '700',
    letterSpacing: -0.5,
    marginBottom: 6,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 14,
    fontWeight: '400',
    textAlign: 'center',
  },
  authCard: {
    marginTop: 26,
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    gap: 14,
  },
  segmentWrap: {
    flexDirection: 'row',
    borderRadius: 14,
    borderWidth: 1,
    padding: 4,
    gap: 4,
  },
  segmentBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 10,
    alignItems: 'center',
  },
  segmentText: {
    fontSize: 14,
    fontWeight: '600',
  },
  fieldGroup: {
    gap: 6,
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '600',
  },
  textInput: {
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    fontSize: 15,
  },
  passwordWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
  },
  passwordInput: {
    flex: 1,
    paddingVertical: 12,
    fontSize: 15,
  },
  alertBox: {
    borderRadius: 12,
    borderWidth: 1,
    paddingHorizontal: 12,
    paddingVertical: 10,
    marginTop: 4,
  },
  alertText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 18,
  },
  submitBtn: {
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  submitBtnText: {
    fontSize: 15,
    fontWeight: '700',
  },
  dotsSection: {
    alignItems: 'center',
    gap: 12,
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
    textAlign: 'center',
  },
  hintText: {
    fontSize: 13,
    textAlign: 'center',
  },
  keypadSection: {
    width: '100%',
    alignItems: 'center',
    gap: 8,
  },
  keypad: {
    width: '100%',
    maxWidth: 320,
    gap: 12,
  },
  keypadRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 18,
  },
  keyButton: {
    flex: 1,
    aspectRatio: 1.15,
    maxHeight: 72,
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
  switchLinkBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  switchLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },
});
