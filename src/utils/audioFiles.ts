import { Platform } from 'react-native';
import { File } from 'expo-file-system';

export function deleteAudioFileSafely(uri?: string): void {
  if (!uri || Platform.OS === 'web') return;
  try {
    const file = new File(uri);
    if (file.exists) {
      file.delete();
    }
  } catch {
    // Ignore file cleanup errors if already removed
  }
}
