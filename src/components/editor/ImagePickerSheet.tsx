import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import * as ImagePicker from 'expo-image-picker';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import type { ThemeColors } from '@/theme/colors';
import { persistImageFileAsync } from '@/utils/audioFiles';

export interface PickedImageAsset {
  uri: string;
  width?: number;
  height?: number;
}

interface ImagePickerSheetProps {
  visible: boolean;
  colors: ThemeColors;
  onClose: () => void;
  onImagesPicked: (images: PickedImageAsset[]) => void;
}

export function ImagePickerSheet({
  visible,
  colors,
  onClose,
  onImagesPicked,
}: ImagePickerSheetProps) {
  const [busy, setBusy] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleClose = () => {
    if (busy) return;
    setErrorMsg(null);
    onClose();
  };

  const handleTakePhoto = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const perm = await ImagePicker.requestCameraPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Camera permission is required to take a photo.');
        return;
      }

      const result = await ImagePicker.launchCameraAsync({
        mediaTypes: ['images'],
        allowsEditing: true,
        quality: 0.85,
      });

      if (!result.canceled && result.assets.length > 0) {
        const saved: PickedImageAsset[] = [];
        for (const asset of result.assets) {
          const uri = await persistImageFileAsync(asset.uri);
          saved.push({ uri, width: asset.width, height: asset.height });
        }
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        onImagesPicked(saved);
        onClose();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Camera is unavailable on this device.'
      );
    } finally {
      setBusy(false);
    }
  };

  const handleChooseLibrary = async () => {
    setErrorMsg(null);
    setBusy(true);
    try {
      const perm = await ImagePicker.requestMediaLibraryPermissionsAsync();
      if (!perm.granted) {
        setErrorMsg('Photo library permission is required to select images.');
        return;
      }

      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        allowsMultipleSelection: true,
        quality: 0.85,
      });

      if (!result.canceled && result.assets.length > 0) {
        const saved: PickedImageAsset[] = [];
        for (const asset of result.assets) {
          const uri = await persistImageFileAsync(asset.uri);
          saved.push({ uri, width: asset.width, height: asset.height });
        }
        if (Platform.OS !== 'web') {
          Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
        }
        onImagesPicked(saved);
        onClose();
      }
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to open photo library.'
      );
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal
      visible={visible}
      transparent
      animationType="slide"
      onRequestClose={handleClose}
    >
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surfaceElevated,
              borderColor: colors.border,
            },
          ]}
          onPress={(e) => e.stopPropagation()}
        >
          <View style={[styles.handle, { backgroundColor: colors.border }]} />

          <View style={styles.headerRow}>
            <Text style={[styles.title, { color: colors.text }]}>Add Image</Text>
            <Pressable
              onPress={handleClose}
              style={[
                styles.closeBtn,
                { backgroundColor: colors.surfaceSecondary },
              ]}
            >
              <Text style={[styles.closeText, { color: colors.textSecondary }]}>
                Cancel
              </Text>
            </Pressable>
          </View>

          {errorMsg ? (
            <View
              style={[
                styles.errorBox,
                { backgroundColor: colors.dangerSoft },
              ]}
            >
              <Text style={[styles.errorText, { color: colors.danger }]}>
                {errorMsg}
              </Text>
            </View>
          ) : null}

          {busy ? (
            <View style={styles.busyWrap}>
              <ActivityIndicator size="small" color={colors.accent} />
              <Text style={[styles.busyText, { color: colors.textSecondary }]}>
                Preparing image...
              </Text>
            </View>
          ) : (
            <View style={styles.optionsList}>
              <Pressable
                onPress={handleTakePhoto}
                style={({ pressed }) => [
                  styles.optionRow,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.optionIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="camera-outline"
                    size={22}
                    color={colors.accent}
                  />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={[styles.optionTitle, { color: colors.text }]}>
                    Take Photo
                  </Text>
                  <Text
                    style={[
                      styles.optionSub,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Capture a new image with your camera
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textMuted}
                />
              </Pressable>

              <Pressable
                onPress={handleChooseLibrary}
                style={({ pressed }) => [
                  styles.optionRow,
                  {
                    backgroundColor: colors.surfaceSecondary,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View
                  style={[
                    styles.optionIcon,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons
                    name="images-outline"
                    size={22}
                    color={colors.accent}
                  />
                </View>
                <View style={styles.optionCopy}>
                  <Text style={[styles.optionTitle, { color: colors.text }]}>
                    Choose from Library
                  </Text>
                  <Text
                    style={[
                      styles.optionSub,
                      { color: colors.textSecondary },
                    ]}
                  >
                    Select one or more photos from your gallery
                  </Text>
                </View>
                <Ionicons
                  name="chevron-forward"
                  size={18}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 32,
  },
  handle: {
    width: 40,
    height: 4,
    borderRadius: 2,
    alignSelf: 'center',
    marginBottom: 12,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 16,
  },
  title: {
    fontSize: 18,
    fontWeight: '700',
  },
  closeBtn: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 10,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '600',
  },
  errorBox: {
    borderRadius: 12,
    padding: 12,
    marginBottom: 12,
  },
  errorText: {
    fontSize: 13,
    fontWeight: '500',
  },
  busyWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    paddingVertical: 28,
  },
  busyText: {
    fontSize: 14,
    fontWeight: '500',
  },
  optionsList: {
    gap: 10,
  },
  optionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 14,
    borderRadius: 16,
    gap: 14,
  },
  optionIcon: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  optionCopy: {
    flex: 1,
  },
  optionTitle: {
    fontSize: 16,
    fontWeight: '700',
  },
  optionSub: {
    fontSize: 12,
    marginTop: 2,
  },
});
