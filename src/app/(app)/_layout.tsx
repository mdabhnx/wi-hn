import { Stack } from 'expo-router';
import { useTheme } from '@/context/ThemeContext';

export default function AppGroupLayout() {
  const { colors } = useTheme();

  return (
    <Stack
      screenOptions={{
        headerShown: false,
        contentStyle: { backgroundColor: colors.background },
        animation: 'slide_from_right',
      }}
    >
      <Stack.Screen name="index" />
      <Stack.Screen name="note/[id]" />
      <Stack.Screen name="settings" />
    </Stack>
  );
}
