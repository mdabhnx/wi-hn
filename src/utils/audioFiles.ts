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

export function fileExistsLocally(uri?: string): boolean {
  if (!uri) return false;
  if (Platform.OS === 'web') {
    return uri.startsWith('http') || uri.startsWith('blob:') || uri.startsWith('data:');
  }
  try {
    return new File(uri).exists;
  } catch {
    return false;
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

export function inferMediaInfo(
  uriOrPath: string,
  kind: 'image' | 'audio'
): { ext: string; contentType: string } {
  const match = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(uriOrPath);
  const rawExt = match ? match[1].toLowerCase() : '';

  if (kind === 'image') {
    if (rawExt === 'png') return { ext: 'png', contentType: 'image/png' };
    if (rawExt === 'webp') return { ext: 'webp', contentType: 'image/webp' };
    if (rawExt === 'heic') return { ext: 'heic', contentType: 'image/heic' };
    return { ext: rawExt || 'jpg', contentType: 'image/jpeg' };
  }

  if (rawExt === 'wav') return { ext: 'wav', contentType: 'audio/wav' };
  if (rawExt === 'mp3') return { ext: 'mp3', contentType: 'audio/mpeg' };
  if (rawExt === 'caf') return { ext: 'caf', contentType: 'audio/x-caf' };
  return { ext: rawExt || 'm4a', contentType: 'audio/mp4' };
}

export async function readMediaBytesAsync(
  uri: string
): Promise<Uint8Array<ArrayBuffer> | null> {
  try {
    if (Platform.OS === 'web') {
      const response = await fetch(uri);
      if (!response.ok) return null;
      const buf = await response.arrayBuffer();
      return new Uint8Array(buf);
    }
    const file = new File(uri);
    if (!file.exists) return null;
    return await file.bytes();
  } catch {
    return null;
  }
}

export async function writeDownloadedMediaAsync(
  kind: 'image' | 'audio',
  filename: string,
  blobOrBytes: Blob | Uint8Array | ArrayBuffer
): Promise<string | null> {
  try {
    const bytes =
      blobOrBytes instanceof Blob
        ? new Uint8Array(await blobOrBytes.arrayBuffer())
        : blobOrBytes instanceof ArrayBuffer
          ? new Uint8Array(blobOrBytes)
          : blobOrBytes;

    if (Platform.OS === 'web') {
      const { contentType } = inferMediaInfo(filename, kind);
      const blob = new Blob([bytes.buffer as ArrayBuffer], { type: contentType });
      return URL.createObjectURL(blob);
    }

    const folderName = kind === 'image' ? 'note_images' : 'note_audio';
    const dir = new Directory(Paths.document, folderName);
    dir.create({ intermediates: true, idempotent: true });

    const safeName = filename.replace(/[^a-zA-Z0-9._-]/g, '_');
    const dest = new File(dir, safeName);
    await dest.write(bytes);
    return dest.uri;
  } catch {
    return null;
  }
}
