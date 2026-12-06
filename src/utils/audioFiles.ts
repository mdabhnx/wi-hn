import { Platform } from 'react-native';
import { Directory, File, Paths } from 'expo-file-system';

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

export async function persistImageFileAsync(sourceUri: string): Promise<string> {
  if (Platform.OS === 'web') {
    return sourceUri;
  }
  try {
    const imagesDir = new Directory(Paths.document, 'note_images');
    imagesDir.create({ intermediates: true, idempotent: true });

    const extMatch = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(sourceUri);
    const ext = extMatch ? extMatch[1].toLowerCase() : 'jpg';
    const filename = `img_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.${ext}`;
    const dest = new File(imagesDir, filename);

    await new File(sourceUri).copy(dest, { overwrite: true });
    return dest.uri;
  } catch {
    return sourceUri;
  }
}
