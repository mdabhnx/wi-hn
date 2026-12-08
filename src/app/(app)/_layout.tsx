import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Stack } from 'expo-router';
import { MacDockBar } from '@/components/navigation/MacDockBar';
import { useTheme } from '@/context/ThemeContext';

export default function AppGroupLayout() {
  const { colors } = useTheme();

  return (
    <View style={[styles.root, { backgroundColor: colors.background }]}>
      <Stack
        screenOptions={{
          headerShown: false,
          contentStyle: { backgroundColor: colors.background },
          animation: 'fade',
        }}
      >
        <Stack.Screen name="index" />
        <Stack.Screen name="todos" />
        <Stack.Screen name="alarms" />
        <Stack.Screen name="settings" />
        <Stack.Screen
          name="note/[id]"
          options={{ animation: 'slide_from_right' }}
        />
      </Stack>

      <MacDockBar />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
});
