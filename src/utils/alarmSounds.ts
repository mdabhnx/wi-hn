import { Platform } from 'react-native';
import type { AudioSource } from 'expo-audio';
import { Directory, File, Paths } from 'expo-file-system';
import type { AlarmSoundId } from '@/types/alarm';
import { deleteAudioFileSafely, fileExistsLocally } from '@/utils/audioFiles';

export interface BundledAlarmSound {
  id: Exclude<AlarmSoundId, 'custom'>;
  name: string;
  description: string;
  asset: number | null;
  androidChannelId: string;
  androidChannelName: string;
  notificationSoundFile: string | null;
}

const CLASSIC_ASSET = require('../../assets/sounds/alarm.wav') as number;
const CHIME_ASSET = require('../../assets/sounds/alarm_chime.wav') as number;
const RADAR_ASSET = require('../../assets/sounds/alarm_radar.wav') as number;
const SIREN_ASSET = require('../../assets/sounds/alarm_siren.wav') as number;
const ZEN_ASSET = require('../../assets/sounds/alarm_zen.wav') as number;

export const BUNDLED_ALARM_SOUNDS: BundledAlarmSound[] = [
  {
    id: 'classic',
    name: 'Classic Pulse',
    description: 'Crisp traditional alarm pulse',
    asset: CLASSIC_ASSET,
    androidChannelId: 'alarm-classic-v2',
    androidChannelName: 'Alarms · Classic Pulse',
    notificationSoundFile: 'alarm.wav',
  },
  {
    id: 'chime',
    name: 'Morning Chimes',
    description: 'Gentle rising harmonic arpeggio',
    asset: CHIME_ASSET,
    androidChannelId: 'alarm-chime-v2',
    androidChannelName: 'Alarms · Morning Chimes',
    notificationSoundFile: 'alarm_chime.wav',
  },
  {
    id: 'radar',
    name: 'Radar Beep',
    description: 'Sharp rhythmic sonar beep',
    asset: RADAR_ASSET,
    androidChannelId: 'alarm-radar-v2',
    androidChannelName: 'Alarms · Radar Beep',
    notificationSoundFile: 'alarm_radar.wav',
  },
  {
    id: 'siren',
    name: 'Critical Siren',
    description: 'High-urgency dual-tone alert',
    asset: SIREN_ASSET,
    androidChannelId: 'alarm-siren-v2',
    androidChannelName: 'Alarms · Critical Siren',
    notificationSoundFile: 'alarm_siren.wav',
  },
  {
    id: 'zen',
    name: 'Zen Bell',
    description: 'Warm resonant temple bell',
    asset: ZEN_ASSET,
    androidChannelId: 'alarm-zen-v2',
    androidChannelName: 'Alarms · Zen Bell',
    notificationSoundFile: 'alarm_zen.wav',
  },
  {
    id: 'vibrate_only',
    name: 'Vibrate Only',
    description: 'Silent audio with haptic vibration',
    asset: null,
    androidChannelId: 'alarm-vibrate-only-v2',
    androidChannelName: 'Alarms · Vibrate Only',
    notificationSoundFile: null,
  },
];

export function getBundledSoundMeta(soundId: AlarmSoundId): BundledAlarmSound {
  const found = BUNDLED_ALARM_SOUNDS.find((s) => s.id === soundId);
  return found ?? BUNDLED_ALARM_SOUNDS[0];
}

export function getAlarmSoundDisplayName(
  soundId: AlarmSoundId,
  customSoundName?: string | null
): string {
  if (soundId === 'custom') {
    return customSoundName?.trim() || 'Custom Audio';
  }
  return getBundledSoundMeta(soundId).name;
}

export function getAlarmAudioSource(
  soundId: AlarmSoundId,
  customSoundUri?: string | null
): AudioSource | null {
  if (soundId === 'vibrate_only') {
    return null;
  }
  if (soundId === 'custom') {
    if (customSoundUri && fileExistsLocally(customSoundUri)) {
      return { uri: customSoundUri };
    }
    return CLASSIC_ASSET;
  }
  return getBundledSoundMeta(soundId).asset;
}

export function getAlarmNotificationChannelConfig(soundId: AlarmSoundId): {
  channelId: string;
  soundFile: string | null;
} {
  if (soundId === 'custom') {
    // OS background notifications only support bundled sound files; foreground takeover plays custom audio.
    const fallback = BUNDLED_ALARM_SOUNDS[0];
    return {
      channelId: fallback.androidChannelId,
      soundFile: fallback.notificationSoundFile,
    };
  }
  const meta = getBundledSoundMeta(soundId);
  return {
    channelId: meta.androidChannelId,
    soundFile: meta.notificationSoundFile,
  };
}

export async function persistCustomAlarmSoundAsync(
  sourceUri: string,
  originalName?: string | null
): Promise<{ uri: string; name: string }> {
  const cleanName = (originalName ?? '').trim() || 'Custom Audio';

  if (Platform.OS === 'web') {
    return { uri: sourceUri, name: cleanName };
  }

  const soundsDir = new Directory(Paths.document, 'alarm_sounds');
  soundsDir.create({ intermediates: true, idempotent: true });

  const extMatch = /\.([a-zA-Z0-9]+)(?:\?.*)?$/.exec(
    originalName || sourceUri
  );
  const ext = extMatch ? extMatch[1].toLowerCase() : 'mp3';
  const filename = `alarm_custom_${Date.now()}_${Math.random()
    .toString(36)
    .slice(2, 7)}.${ext}`;
  const dest = new File(soundsDir, filename);

  await new File(sourceUri).copy(dest, { overwrite: true });
  return { uri: dest.uri, name: cleanName };
}

export function deleteCustomAlarmSoundSafely(uri?: string | null): void {
  if (!uri) return;
  deleteAudioFileSafely(uri);
}
