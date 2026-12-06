import React, { useCallback, useState } from 'react';
import {
  FlatList,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useFocusEffect } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import * as Haptics from 'expo-haptics';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { useAuth } from '@/context/AuthContext';
import { useTheme } from '@/context/ThemeContext';
import {
  createNote,
  deleteNote,
  getAllNotes,
  togglePinNote,
} from '@/db/notesRepo';
import { getTagColor } from '@/theme/colors';
import { getFontLabel, resolveFontStyle } from '@/theme/fonts';
import type { Note } from '@/types/note';
import { formatRelativeTime } from '@/utils/blocks';

export default function NotesHomeScreen() {
  const db = useSQLiteContext();
  const { lockApp } = useAuth();
  const { colors, isDark, defaultFontFamily, defaultFontSize } = useTheme();

  const [notes, setNotes] = useState<Note[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [noteToDelete, setNoteToDelete] = useState<Note | null>(null);

  const loadNotes = useCallback(
    async (query: string) => {
      try {
        const result = await getAllNotes(db, query);
        setNotes(result);
      } finally {
        setIsLoading(false);
      }
    },
    [db]
  );

  useFocusEffect(
    useCallback(() => {
      loadNotes(searchQuery);
    }, [loadNotes, searchQuery])
  );

  const handleSearchChange = (text: string) => {
    setSearchQuery(text);
    loadNotes(text);
  };

  const handleCreateNote = async () => {
    if (Platform.OS !== 'web') {
      Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    }
    const created = await createNote(db, {
      fontFamily: defaultFontFamily,
      fontSize: defaultFontSize,
    });
    router.push({
      pathname: '/note/[id]',
      params: { id: String(created.id) },
    });
  };

  const handleTogglePin = async (note: Note) => {
    if (Platform.OS !== 'web') {
      Haptics.selectionAsync().catch(() => {});
    }
    await togglePinNote(db, note.id, !note.isPinned);
    await loadNotes(searchQuery);
  };

  const handleDeleteNote = (note: Note) => {
    setNoteToDelete(note);
  };

  const handleConfirmDelete = async () => {
    if (!noteToDelete) return;
    const targetId = noteToDelete.id;
    setNoteToDelete(null);
    await deleteNote(db, targetId);
    await loadNotes(searchQuery);
  };

  const renderNoteCard = ({ item }: { item: Note }) => {
    const tagColor = getTagColor(item.colorTag, isDark);
    const titleFont = resolveFontStyle(item.fontFamily, true, false);
    const previewFont = resolveFontStyle(item.fontFamily, false, false);
    const hasTitle = item.title.trim().length > 0;
    const hasBody = item.plainText.trim().length > 0;
    const voiceCount = item.blocks.filter(
      (b) => b.type === 'audio' && Boolean(b.audioUri)
    ).length;
    const imageCount = item.blocks.filter(
      (b) => b.type === 'image' && Boolean(b.imageUri)
    ).length;

    return (
      <Pressable
        onPress={() =>
          router.push({
            pathname: '/note/[id]',
            params: { id: String(item.id) },
          })
        }
        onLongPress={() => handleTogglePin(item)}
        style={({ pressed }) => [
          styles.noteCard,
          {
            backgroundColor: colors.surface,
            borderColor: colors.border,
            shadowColor: colors.shadowColor,
            opacity: pressed ? 0.92 : 1,
          },
        ]}
      >
        {tagColor ? (
          <View style={[styles.tagStripe, { backgroundColor: tagColor }]} />
        ) : null}

        <View style={styles.cardBody}>
          <View style={styles.cardHeaderRow}>
            <Text
              numberOfLines={1}
              style={[
                styles.cardTitle,
                titleFont,
                { color: hasTitle ? colors.text : colors.textMuted },
              ]}
            >
              {hasTitle ? item.title : 'Untitled Note'}
            </Text>

            <View style={styles.cardActions}>
              <Pressable
                onPress={() => handleTogglePin(item)}
                hitSlop={8}
                accessibilityLabel={item.isPinned ? 'Unpin note' : 'Pin note'}
              >
                <Ionicons
                  name={item.isPinned ? 'pin' : 'pin-outline'}
                  size={17}
                  color={item.isPinned ? colors.accent : colors.textMuted}
                />
              </Pressable>
              <Pressable
                onPress={() => handleDeleteNote(item)}
                hitSlop={8}
                accessibilityLabel="Delete note"
              >
                <Ionicons
                  name="trash-outline"
                  size={17}
                  color={colors.textMuted}
                />
              </Pressable>
            </View>
          </View>

          <Text
            numberOfLines={2}
            style={[
              styles.cardPreview,
              previewFont,
              { color: hasBody ? colors.textSecondary : colors.textMuted },
            ]}
          >
            {hasBody ? item.plainText : 'Empty note — tap to start writing'}
          </Text>

          <View style={styles.cardFooter}>
            <Text style={[styles.metaText, { color: colors.textMuted }]}>
              {formatRelativeTime(item.updatedAt)}
            </Text>
            <View style={styles.footerBadges}>
              {imageCount > 0 ? (
                <View
                  style={[
                    styles.voiceBadge,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons name="image" size={11} color={colors.accent} />
                  <Text style={[styles.voiceBadgeText, { color: colors.accent }]}>
                    {imageCount}
                  </Text>
                </View>
              ) : null}
              {voiceCount > 0 ? (
                <View
                  style={[
                    styles.voiceBadge,
                    { backgroundColor: colors.accentSoft },
                  ]}
                >
                  <Ionicons name="mic" size={11} color={colors.accent} />
                  <Text style={[styles.voiceBadgeText, { color: colors.accent }]}>
                    {voiceCount}
                  </Text>
                </View>
              ) : null}
              <View
                style={[
                  styles.fontPill,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Text style={[styles.fontPillText, { color: colors.textSecondary }]}>
                  {getFontLabel(item.fontFamily)} · {item.fontSize}pt
                </Text>
              </View>
            </View>
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      {/* Top Bar */}
      <View style={styles.header}>
        <View>
          <Text style={[styles.headerTitle, { color: colors.text }]}>
            Wihn Notes
          </Text>
          <Text style={[styles.headerSubtitle, { color: colors.textSecondary }]}>
            {notes.length} {notes.length === 1 ? 'note' : 'notes'} · Local SQLite
          </Text>
        </View>

        <View style={styles.headerButtons}>
          <Pressable
            onPress={lockApp}
            accessibilityLabel="Lock vault"
            style={({ pressed }) => [
              styles.iconBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="lock-closed-outline" size={20} color={colors.text} />
          </Pressable>

          <Pressable
            onPress={() => router.push('/settings')}
            accessibilityLabel="Open settings"
            style={({ pressed }) => [
              styles.iconBtn,
              {
                backgroundColor: colors.surface,
                borderColor: colors.border,
                opacity: pressed ? 0.75 : 1,
              },
            ]}
          >
            <Ionicons name="settings-outline" size={20} color={colors.text} />
          </Pressable>
        </View>
      </View>

      {/* Search Bar */}
      <View style={styles.searchWrap}>
        <View
          style={[
            styles.searchBox,
            {
              backgroundColor: colors.surface,
              borderColor: colors.border,
            },
          ]}
        >
          <Ionicons name="search" size={18} color={colors.textMuted} />
          <TextInput
            value={searchQuery}
            onChangeText={handleSearchChange}
            placeholder="Search notes..."
            placeholderTextColor={colors.textMuted}
            style={[styles.searchInput, { color: colors.text }]}
            returnKeyType="search"
          />
          {searchQuery.length > 0 ? (
            <Pressable
              onPress={() => handleSearchChange('')}
              hitSlop={8}
              accessibilityLabel="Clear search"
            >
              <Ionicons name="close-circle" size={18} color={colors.textMuted} />
            </Pressable>
          ) : null}
        </View>
      </View>

      {/* Notes List */}
      <FlatList
        data={notes}
        keyExtractor={(item) => String(item.id)}
        renderItem={renderNoteCard}
        contentContainerStyle={[
          styles.listContent,
          notes.length === 0 && styles.emptyListContainer,
        ]}
        showsVerticalScrollIndicator={false}
        ListEmptyComponent={
          isLoading ? undefined : (
            <View style={styles.emptyState}>
              <View
                style={[
                  styles.emptyIconWrap,
                  { backgroundColor: colors.surfaceSecondary },
                ]}
              >
                <Ionicons
                  name={searchQuery ? 'search-outline' : 'document-text-outline'}
                  size={34}
                  color={colors.accent}
                />
              </View>
              <Text style={[styles.emptyTitle, { color: colors.text }]}>
                {searchQuery ? 'No matching notes' : 'Your notebook is empty'}
              </Text>
              <Text
                style={[styles.emptySubtitle, { color: colors.textSecondary }]}
              >
                {searchQuery
                  ? 'Try a different search keyword.'
                  : 'Tap the + button below to write your first note.'}
              </Text>
            </View>
          )
        }
      />

      {/* Floating New Note Button */}
      <Pressable
        onPress={handleCreateNote}
        accessibilityLabel="Create new note"
        style={({ pressed }) => [
          styles.fab,
          {
            backgroundColor: colors.accent,
            shadowColor: colors.shadowColor,
            transform: [{ scale: pressed ? 0.94 : 1 }],
          },
        ]}
      >
        <Ionicons name="add" size={28} color={colors.accentText} />
      </Pressable>

      <ConfirmDeleteModal
        visible={noteToDelete !== null}
        noteTitle={noteToDelete?.title}
        colors={colors}
        onCancel={() => setNoteToDelete(null)}
        onConfirm={handleConfirmDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  safe: {
    flex: 1,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 20,
    paddingTop: 10,
    paddingBottom: 14,
  },
  headerTitle: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.6,
  },
  headerSubtitle: {
    fontSize: 13,
    marginTop: 2,
  },
  headerButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  iconBtn: {
    width: 42,
    height: 42,
    borderRadius: 14,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchWrap: {
    paddingHorizontal: 20,
    marginBottom: 12,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderRadius: 14,
    paddingHorizontal: 14,
    height: 44,
    gap: 10,
  },
  searchInput: {
    flex: 1,
    fontSize: 15,
    paddingVertical: 0,
  },
  listContent: {
    paddingHorizontal: 20,
    paddingTop: 4,
    paddingBottom: 100,
    gap: 12,
  },
  emptyListContainer: {
    flexGrow: 1,
    justifyContent: 'center',
  },
  noteCard: {
    flexDirection: 'row',
    borderRadius: 18,
    borderWidth: 1,
    overflow: 'hidden',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 8,
    elevation: 1,
  },
  tagStripe: {
    width: 5,
  },
  cardBody: {
    flex: 1,
    padding: 16,
    gap: 8,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  cardTitle: {
    flex: 1,
    fontSize: 17,
    letterSpacing: -0.2,
  },
  cardActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  cardPreview: {
    fontSize: 14,
    lineHeight: 20,
  },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  metaText: {
    fontSize: 12,
    fontWeight: '500',
  },
  fontPill: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 8,
  },
  footerBadges: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  voiceBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 8,
  },
  voiceBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fontPillText: {
    fontSize: 11,
    fontWeight: '600',
  },
  emptyState: {
    alignItems: 'center',
    paddingHorizontal: 32,
  },
  emptyIconWrap: {
    width: 72,
    height: 72,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: {
    fontSize: 19,
    fontWeight: '700',
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  fab: {
    position: 'absolute',
    right: 22,
    bottom: 26,
    width: 60,
    height: 60,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.25,
    shadowRadius: 12,
    elevation: 6,
  },
});
