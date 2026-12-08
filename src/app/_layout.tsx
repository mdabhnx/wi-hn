import React, { useEffect } from 'react';
import { ActivityIndicator, View } from 'react-native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { SQLiteProvider } from 'expo-sqlite';
import { useFonts } from 'expo-font';
import {
  Inter_400Regular,
  Inter_400Regular_Italic,
  Inter_700Bold,
  Inter_700Bold_Italic,
} from '@expo-google-fonts/inter';
import {
  Lora_400Regular,
  Lora_400Regular_Italic,
  Lora_700Bold,
  Lora_700Bold_Italic,
} from '@expo-google-fonts/lora';
import {
  JetBrainsMono_400Regular,
  JetBrainsMono_400Regular_Italic,
  JetBrainsMono_700Bold,
  JetBrainsMono_700Bold_Italic,
} from '@expo-google-fonts/jetbrains-mono';
import { Caveat_400Regular, Caveat_700Bold } from '@expo-google-fonts/caveat';
import {
  LexendDeca_400Regular,
  LexendDeca_700Bold,
} from '@expo-google-fonts/lexend-deca';
import {
  Livvic_400Regular,
  Livvic_400Regular_Italic,
  Livvic_700Bold,
  Livvic_700Bold_Italic,
} from '@expo-google-fonts/livvic';
import { AuthProvider, useAuth } from '@/context/AuthContext';
import { AlarmProvider } from '@/context/AlarmContext';
import { ReminderAlarmProvider } from '@/context/ReminderAlarmContext';
import { SyncProvider } from '@/context/SyncContext';
import { ThemeProvider, useTheme } from '@/context/ThemeContext';
import { DATABASE_NAME, migrateDbIfNeeded } from '@/db/database';

SplashScreen.preventAutoHideAsync().catch(() => {});

function RootNavigator() {
  const { isAuthReady, isUnlocked, needsPasscodeSetup } = useAuth();
  const { colors, isDark, isThemeReady } = useTheme();

  const isAppReady = isThemeReady && isAuthReady;
  const canAccessApp = isUnlocked && !needsPasscodeSetup;

  useEffect(() => {
    if (isAppReady) {
      SplashScreen.hideAsync().catch(() => {});
    }
  }, [isAppReady]);

  if (!isAppReady) {
    return (
      <View
        style={{
          flex: 1,
          backgroundColor: colors.background,
          alignItems: 'center',
          justifyContent: 'center',
        }}
      >
        <ActivityIndicator size="large" color={colors.accent} />
      </View>
    );
  }

  return (
    <>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
        }}
      >
        <Stack.Protected guard={canAccessApp}>
          <Stack.Screen name="(app)" />
        </Stack.Protected>

        <Stack.Protected guard={!canAccessApp}>
          <Stack.Screen name="lock" />
        </Stack.Protected>
      </Stack>
    </>
  );
}

export default function RootLayout() {
  const [fontsLoaded, fontError] = useFonts({
    Inter_400Regular,
    Inter_400Regular_Italic,
    Inter_700Bold,
    Inter_700Bold_Italic,
    Lora_400Regular,
    Lora_400Regular_Italic,
    Lora_700Bold,
    Lora_700Bold_Italic,
    JetBrainsMono_400Regular,
    JetBrainsMono_400Regular_Italic,
    JetBrainsMono_700Bold,
    JetBrainsMono_700Bold_Italic,
    Caveat_400Regular,
    Caveat_700Bold,
    LexendDeca_400Regular,
    LexendDeca_700Bold,
    Livvic_400Regular,
    Livvic_400Regular_Italic,
    Livvic_700Bold,
    Livvic_700Bold_Italic,
  });

  if (!fontsLoaded && !fontError) {
    return null;
  }

  return (
    <SQLiteProvider
      databaseName={DATABASE_NAME}
      onInit={migrateDbIfNeeded}
    >
      <ThemeProvider>
        <AuthProvider>
          <AlarmProvider>
            <ReminderAlarmProvider>
              <SyncProvider>
                <RootNavigator />
              </SyncProvider>
            </ReminderAlarmProvider>
          </AlarmProvider>
        </AuthProvider>
      </ThemeProvider>
    </SQLiteProvider>
  );
}
