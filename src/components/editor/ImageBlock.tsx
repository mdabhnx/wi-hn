import React, { useState } from 'react';
import {
  Modal,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextStyle,
} from 'react-native';
import { Image } from 'expo-image';
import { Ionicons } from '@expo/vector-icons';
import type { ThemeColors } from '@/theme/colors';
import type { NoteBlock } from '@/types/note';

interface ImageBlockProps {
  block: NoteBlock;
  colors: ThemeColors;
  onFocus: (id: string) => void;
  onUpdateCaption: (id: string, caption: string) => void;
  onDelete: (id: string) => void;
}

export function ImageBlock({
  block,
  colors,
  onFocus,
  onUpdateCaption,
  onDelete,
}: ImageBlockProps) {
  const [previewOpen, setPreviewOpen] = useState(false);

  if (!block.imageUri) return null;

  const rawRatio =
    block.imageWidth && block.imageHeight && block.imageHeight > 0
      ? block.imageWidth / block.imageHeight
      : 4 / 3;
  const clampedRatio = Math.max(0.75, Math.min(1.85, rawRatio));

  return (
    <View style={styles.container}>
      <Pressable
        onPress={() => {
          onFocus(block.id);
          setPreviewOpen(true);
        }}
        style={[
          styles.imageFrame,
          {
            backgroundColor: colors.surfaceSecondary,
            aspectRatio: clampedRatio,
          },
        ]}
        accessibilityLabel="View full image"
      >
        <Image
          source={{ uri: block.imageUri }}
          style={styles.image}
          contentFit="cover"
          transition={180}
        />

        <View style={styles.overlayActions}>
          <Pressable
            onPress={() => setPreviewOpen(true)}
            hitSlop={6}
            style={styles.overlayPill}
            accessibilityLabel="Expand image"
          >
            <Ionicons name="expand-outline" size={16} color="#FFFFFF" />
          </Pressable>

          <Pressable
            onPress={() => onDelete(block.id)}
            hitSlop={6}
            style={styles.overlayPill}
            accessibilityLabel="Remove image"
          >
            <Ionicons name="trash-outline" size={16} color="#FFFFFF" />
          </Pressable>
        </View>
      </Pressable>

      <TextInput
        value={block.text}
        onFocus={() => onFocus(block.id)}
        onChangeText={(txt) => onUpdateCaption(block.id, txt)}
        placeholder="Add a caption..."
        placeholderTextColor={colors.textMuted}
        style={[
          styles.captionInput,
          { color: colors.textSecondary },
          Platform.OS === 'web' && ({ outlineWidth: 0 } as unknown as TextStyle),
        ]}
      />

      {/* Fullscreen Lightbox */}
      <Modal
        visible={previewOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setPreviewOpen(false)}
      >
        <View style={styles.lightboxBackdrop}>
          <Pressable
            onPress={() => setPreviewOpen(false)}
            style={styles.lightboxClose}
            accessibilityLabel="Close image preview"
          >
            <Ionicons name="close" size={24} color="#FFFFFF" />
          </Pressable>

          <Image
            source={{ uri: block.imageUri }}
            style={styles.lightboxImage}
            contentFit="contain"
          />

          {block.text.trim().length > 0 ? (
            <Text style={styles.lightboxCaption}>{block.text.trim()}</Text>
          ) : null}
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    marginVertical: 8,
    gap: 6,
  },
  imageFrame: {
    width: '100%',
    maxHeight: 340,
    borderRadius: 16,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    width: '100%',
    height: '100%',
  },
  overlayActions: {
    position: 'absolute',
    top: 10,
    right: 10,
    flexDirection: 'row',
    gap: 8,
  },
  overlayPill: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: 'rgba(10, 19, 17, 0.58)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  captionInput: {
    fontSize: 13,
    fontStyle: 'italic',
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  lightboxBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0, 0, 0, 0.94)',
    justifyContent: 'center',
    alignItems: 'center',
    padding: 16,
  },
  lightboxClose: {
    position: 'absolute',
    top: 52,
    right: 20,
    zIndex: 10,
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  lightboxImage: {
    width: '100%',
    height: '78%',
  },
  lightboxCaption: {
    color: '#E5E7EB',
    fontSize: 14,
    marginTop: 14,
    textAlign: 'center',
    paddingHorizontal: 20,
  },
});
