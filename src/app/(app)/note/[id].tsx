import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  Share,
  StyleSheet,
  Text,
  TextInput,
  View,
  type TextInputProps,
  type TextStyle,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { router, useLocalSearchParams } from 'expo-router';
import { useSQLiteContext } from 'expo-sqlite';
import { Ionicons } from '@expo/vector-icons';
import { ConfirmDeleteModal } from '@/components/ConfirmDeleteModal';
import { EditorToolbar } from '@/components/editor/EditorToolbar';
import {
  ImagePickerSheet,
  type PickedImageAsset,
} from '@/components/editor/ImagePickerSheet';
import { RichBlockRow } from '@/components/editor/RichBlockRow';
import { TypographySheet } from '@/components/editor/TypographySheet';
import { useTheme } from '@/context/ThemeContext';
import {
  deleteNote,
  getNoteById,
  updateNote,
} from '@/db/notesRepo';
import { getTagColor } from '@/theme/colors';
import { resolveFontStyle } from '@/theme/fonts';
import type {
  BlockType,
  FontFamilyId,
  Note,
  NoteBlock,
  NoteColorTag,
  TextAlign,
} from '@/types/note';
import { deleteAudioFileSafely } from '@/utils/audioFiles';
import {
  blocksToPlainText,
  countWords,
  createEmptyBlock,
} from '@/utils/blocks';

interface NoteDraft {
  title: string;
  blocks: NoteBlock[];
  fontFamily: FontFamilyId;
  fontSize: number;
  isPinned: boolean;
  colorTag: NoteColorTag;
}

function computeNumberedIndices(blocks: NoteBlock[]): number[] {
  const result: number[] = [];
  let running = 0;
  for (const b of blocks) {
    if (b.type === 'numbered') {
      running += 1;
      result.push(running);
    } else {
      running = 0;
      result.push(0);
    }
  }
  return result;
}

function sanitizeBlocksForStorage(blocks: NoteBlock[]): NoteBlock[] {
  const cleaned = blocks
    .filter((b) => !(b.type === 'audio' && !b.audioUri))
    .map(({ autoRecord: _ignored, ...rest }) => rest);
  return cleaned.length > 0 ? cleaned : [createEmptyBlock()];
}

function isMediaOrDivider(block?: NoteBlock): boolean {
  return (
    !block ||
    block.type === 'divider' ||
    block.type === 'audio' ||
    block.type === 'image'
  );
}

function insertInlineBlocks(
  blocks: NoteBlock[],
  activeId: string | null,
  toInsert: NoteBlock[]
): { nextBlocks: NoteBlock[]; trailingParagraphId: string | null } {
  const idx = activeId ? blocks.findIndex((b) => b.id === activeId) : blocks.length - 1;
  const targetIdx = idx === -1 ? blocks.length - 1 : idx;
  const current = blocks[targetIdx];
  const nextBlocks = [...blocks];

  const replaceEmptyParagraph =
    current && current.type === 'paragraph' && current.text.trim().length === 0;

  let insertEndIndex: number;
  if (replaceEmptyParagraph) {
    nextBlocks.splice(targetIdx, 1, ...toInsert);
    insertEndIndex = targetIdx + toInsert.length - 1;
  } else {
    const insertAt = targetIdx + 1;
    nextBlocks.splice(insertAt, 0, ...toInsert);
    insertEndIndex = insertAt + toInsert.length - 1;
  }

  let trailingParagraphId: string | null = null;
  const after = nextBlocks[insertEndIndex + 1];
  if (isMediaOrDivider(after)) {
    const trailing = createEmptyBlock();
    nextBlocks.splice(insertEndIndex + 1, 0, trailing);
    trailingParagraphId = trailing.id;
  }

  return { nextBlocks, trailingParagraphId };
}

export default function NoteEditorScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const noteId = Number(id);
  const db = useSQLiteContext();
  const { colors, isDark } = useTheme();

  const [loadedNote, setLoadedNote] = useState<Note | null>(null);
  const [draft, setDraft] = useState<NoteDraft | null>(null);
  const [history, setHistory] = useState<NoteDraft[]>([]);
  const [activeBlockId, setActiveBlockId] = useState<string | null>(null);
  const [saveState, setSaveState] = useState<'saved' | 'saving'>('saved');
  const [typographyOpen, setTypographyOpen] = useState(false);
  const [imagePickerOpen, setImagePickerOpen] = useState(false);
  const [deleteModalOpen, setDeleteModalOpen] = useState(false);

  const inputRefs = useRef<Record<string, ComponentRef<typeof TextInput> | null>>({});
  const saveTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const latestDraftRef = useRef<NoteDraft | null>(null);
  const isDeletingRef = useRef(false);

  useEffect(() => {
    let active = true;
    (async () => {
      if (!Number.isFinite(noteId)) return;
      const found = await getNoteById(db, noteId);
      if (!active) return;
      if (!found) {
        router.back();
        return;
      }
      const initialDraft: NoteDraft = {
        title: found.title,
        blocks: found.blocks,
        fontFamily: found.fontFamily,
        fontSize: found.fontSize,
        isPinned: found.isPinned,
        colorTag: found.colorTag,
      };
      setLoadedNote(found);
      setDraft(initialDraft);
      latestDraftRef.current = initialDraft;
      if (found.blocks.length > 0) {
        setActiveBlockId(found.blocks[0].id);
      }
    })();
    return () => {
      active = false;
    };
  }, [db, noteId]);

  const flushSave = useCallback(
    async (data: NoteDraft | null) => {
      if (!data || !Number.isFinite(noteId) || isDeletingRef.current) return;
      await updateNote(db, noteId, {
        title: data.title,
        blocks: sanitizeBlocksForStorage(data.blocks),
        fontFamily: data.fontFamily,
        fontSize: data.fontSize,
        isPinned: data.isPinned,
        colorTag: data.colorTag,
      });
      setSaveState('saved');
    },
    [db, noteId]
  );

  // Flush unsaved draft on unmount
  useEffect(() => {
    return () => {
      if (saveTimerRef.current) {
        clearTimeout(saveTimerRef.current);
      }
      if (latestDraftRef.current && !isDeletingRef.current) {
        updateNote(db, noteId, {
          title: latestDraftRef.current.title,
          blocks: sanitizeBlocksForStorage(latestDraftRef.current.blocks),
          fontFamily: latestDraftRef.current.fontFamily,
          fontSize: latestDraftRef.current.fontSize,
          isPinned: latestDraftRef.current.isPinned,
          colorTag: latestDraftRef.current.colorTag,
        }).catch(() => {});
      }
    };
  }, [db, noteId]);

  const commitDraft = useCallback(
    (updater: (prev: NoteDraft) => NoteDraft, recordHistory = true) => {
      setDraft((prev) => {
        if (!prev) return prev;
        if (recordHistory) {
          setHistory((h) => [...h.slice(-24), prev]);
        }
        const next = updater(prev);
        latestDraftRef.current = next;
        setSaveState('saving');
        if (saveTimerRef.current) {
          clearTimeout(saveTimerRef.current);
        }
        saveTimerRef.current = setTimeout(() => {
          flushSave(latestDraftRef.current);
        }, 350);
        return next;
      });
    },
    [flushSave]
  );

  const registerRef = useCallback(
    (blockId: string, ref: ComponentRef<typeof TextInput> | null) => {
      inputRefs.current[blockId] = ref;
    },
    []
  );

  const focusBlock = useCallback((blockId: string) => {
    setActiveBlockId(blockId);
    setTimeout(() => {
      inputRefs.current[blockId]?.focus();
    }, 20);
  }, []);

  const handleUndo = () => {
    if (history.length === 0) return;
    const previous = history[history.length - 1];
    setHistory((h) => h.slice(0, -1));
    setDraft(previous);
    latestDraftRef.current = previous;
    flushSave(previous);
  };

  const handleBack = async () => {
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    await flushSave(latestDraftRef.current);
    router.back();
  };

  const handleShare = async () => {
    if (!draft) return;
    const body = blocksToPlainText(draft.blocks);
    const content = draft.title.trim()
      ? `${draft.title.trim()}\n\n${body}`
      : body;
    await Share.share({
      title: draft.title.trim() || 'WI@HN Note',
      message: content || '(Empty note)',
    });
  };

  const handleDelete = () => {
    setDeleteModalOpen(true);
  };

  const handleConfirmDelete = async () => {
    setDeleteModalOpen(false);
    isDeletingRef.current = true;
    if (saveTimerRef.current) {
      clearTimeout(saveTimerRef.current);
    }
    await deleteNote(db, noteId);
    router.back();
  };

  const handleBlockChangeText = useCallback(
    (blockId: string, newText: string) => {
      const currentBlock = latestDraftRef.current?.blocks.find(
        (b) => b.id === blockId
      );
      if (!currentBlock) return;

      // Multi-line code blocks keep newlines inline
      if (currentBlock.type !== 'code' && newText.includes('\n')) {
        const parts = newText.split('\n');
        const isList =
          currentBlock.type === 'bullet' ||
          currentBlock.type === 'numbered' ||
          currentBlock.type === 'checklist';

        // Pressing Enter on an empty list item exits list mode
        if (
          isList &&
          currentBlock.text.trim() === '' &&
          parts.length === 2 &&
          parts[0] === '' &&
          parts[1] === ''
        ) {
          commitDraft((prev) => ({
            ...prev,
            blocks: prev.blocks.map((b) =>
              b.id === blockId ? { ...b, type: 'paragraph' } : b
            ),
          }));
          return;
        }

        const nextBlockType: BlockType = isList ? currentBlock.type : 'paragraph';
        const insertedIds: string[] = [];

        commitDraft((prev) => {
          const idx = prev.blocks.findIndex((b) => b.id === blockId);
          if (idx === -1) return prev;

          const updatedCurrent: NoteBlock = {
            ...prev.blocks[idx],
            text: parts[0],
          };

          const createdBlocks: NoteBlock[] = parts.slice(1).map((segment) => {
            const created = createEmptyBlock({
              type: nextBlockType,
              text: segment,
              fontFamily: prev.blocks[idx].fontFamily,
              fontSize: prev.blocks[idx].fontSize,
            });
            insertedIds.push(created.id);
            return created;
          });

          const nextBlocks = [...prev.blocks];
          nextBlocks.splice(idx, 1, updatedCurrent, ...createdBlocks);
          return { ...prev, blocks: nextBlocks };
        });

        const lastInserted = insertedIds[insertedIds.length - 1];
        if (lastInserted) {
          focusBlock(lastInserted);
        }
        return;
      }

      commitDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === blockId ? { ...b, text: newText } : b
        ),
      }));
    },
    [commitDraft, focusBlock]
  );

  const handleBlockKeyPress = useCallback(
    (
      blockId: string,
      e: Parameters<NonNullable<TextInputProps['onKeyPress']>>[0]
    ) => {
      if (e.nativeEvent.key !== 'Backspace') return;
      const currentDraft = latestDraftRef.current;
      if (!currentDraft) return;
      const idx = currentDraft.blocks.findIndex((b) => b.id === blockId);
      if (idx === -1) return;
      const block = currentDraft.blocks[idx];

      if (block.text.length > 0) return;

      // Convert formatted empty block back to plain paragraph first
      if (block.type !== 'paragraph') {
        commitDraft((prev) => ({
          ...prev,
          blocks: prev.blocks.map((b) =>
            b.id === blockId ? { ...b, type: 'paragraph', checked: false } : b
          ),
        }));
        return;
      }

      if (currentDraft.blocks.length <= 1 || idx === 0) return;

      const prevBlock = currentDraft.blocks[idx - 1];
      commitDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.filter((b) => b.id !== blockId),
      }));
      if (prevBlock && prevBlock.type !== 'divider') {
        focusBlock(prevBlock.id);
      }
    },
    [commitDraft, focusBlock]
  );

  const handleToggleCheck = useCallback(
    (blockId: string) => {
      commitDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === blockId ? { ...b, checked: !b.checked } : b
        ),
      }));
    },
    [commitDraft]
  );

  const handleDeleteDivider = useCallback(
    (blockId: string) => {
      commitDraft((prev) => {
        const filtered = prev.blocks.filter((b) => b.id !== blockId);
        return {
          ...prev,
          blocks: filtered.length > 0 ? filtered : [createEmptyBlock()],
        };
      });
    },
    [commitDraft]
  );

  const activeBlock = useMemo(() => {
    if (!draft) return null;
    return (
      draft.blocks.find((b) => b.id === activeBlockId) ??
      draft.blocks[0] ??
      null
    );
  }, [draft, activeBlockId]);

  const numberedIndices = useMemo(
    () => computeNumberedIndices(draft?.blocks ?? []),
    [draft?.blocks]
  );

  const handleToggleStyle = (
    key: 'bold' | 'italic' | 'underline' | 'strikethrough' | 'highlight'
  ) => {
    if (!activeBlock || isMediaOrDivider(activeBlock)) {
      return;
    }
    const isHeading = activeBlock.type === 'h1' || activeBlock.type === 'h2';
    const currentValue =
      key === 'bold' && activeBlock.bold === undefined
        ? isHeading
        : Boolean(activeBlock[key]);

    commitDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === activeBlock.id ? { ...b, [key]: !currentValue } : b
      ),
    }));
  };

  const handleToggleBlockType = (targetType: BlockType) => {
    if (!activeBlock || isMediaOrDivider(activeBlock)) {
      return;
    }
    const nextType: BlockType =
      activeBlock.type === targetType ? 'paragraph' : targetType;
    commitDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === activeBlock.id
          ? {
              ...b,
              type: nextType,
              checked: nextType === 'checklist' ? Boolean(b.checked) : undefined,
            }
          : b
      ),
    }));
  };

  const handleCycleAlign = () => {
    if (!activeBlock || isMediaOrDivider(activeBlock)) {
      return;
    }
    const order: TextAlign[] = ['left', 'center', 'right'];
    const current = activeBlock.align ?? 'left';
    const next = order[(order.indexOf(current) + 1) % order.length];
    commitDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === activeBlock.id ? { ...b, align: next } : b
      ),
    }));
  };

  const handleInsertVoiceNote = () => {
    const voiceBlock = createEmptyBlock({
      type: 'audio',
      text: '',
      autoRecord: true,
    });

    commitDraft((prev) => {
      const { nextBlocks } = insertInlineBlocks(
        prev.blocks,
        activeBlock?.id ?? null,
        [voiceBlock]
      );
      return { ...prev, blocks: nextBlocks };
    }, false);

    setActiveBlockId(voiceBlock.id);
  };

  const handleImagesPicked = useCallback(
    (images: PickedImageAsset[]) => {
      if (images.length === 0) return;
      const imageBlocks = images.map((img) =>
        createEmptyBlock({
          type: 'image',
          text: '',
          imageUri: img.uri,
          imageWidth: img.width,
          imageHeight: img.height,
        })
      );

      let nextFocusId: string | null = null;
      commitDraft((prev) => {
        const { nextBlocks, trailingParagraphId } = insertInlineBlocks(
          prev.blocks,
          activeBlock?.id ?? null,
          imageBlocks
        );
        nextFocusId = trailingParagraphId;
        return { ...prev, blocks: nextBlocks };
      });

      if (nextFocusId) {
        focusBlock(nextFocusId);
      } else {
        setActiveBlockId(imageBlocks[imageBlocks.length - 1].id);
      }
    },
    [activeBlock?.id, commitDraft, focusBlock]
  );

  const handleUpdateImageCaption = useCallback(
    (blockId: string, caption: string) => {
      commitDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === blockId ? { ...b, text: caption } : b
        ),
      }));
    },
    [commitDraft]
  );

  const handleDeleteImage = useCallback(
    (blockId: string) => {
      const target = latestDraftRef.current?.blocks.find(
        (b) => b.id === blockId
      );
      if (target?.imageUri) {
        deleteAudioFileSafely(target.imageUri);
      }
      commitDraft((prev) => {
        const filtered = prev.blocks.filter((b) => b.id !== blockId);
        return {
          ...prev,
          blocks: filtered.length > 0 ? filtered : [createEmptyBlock()],
        };
      });
    },
    [commitDraft]
  );

  const handleSaveAudio = useCallback(
    (
      blockId: string,
      uri: string,
      durationMs: number,
      waveform: number[]
    ) => {
      commitDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === blockId
            ? {
                ...b,
                audioUri: uri,
                audioDurationMs: durationMs,
                waveform,
                autoRecord: false,
              }
            : b
        ),
      }));
    },
    [commitDraft]
  );

  const handleUpdateAudioLabel = useCallback(
    (blockId: string, label: string) => {
      commitDraft((prev) => ({
        ...prev,
        blocks: prev.blocks.map((b) =>
          b.id === blockId ? { ...b, text: label } : b
        ),
      }));
    },
    [commitDraft]
  );

  const handleDeleteAudio = useCallback(
    (blockId: string) => {
      const target = latestDraftRef.current?.blocks.find(
        (b) => b.id === blockId
      );
      if (target?.audioUri) {
        deleteAudioFileSafely(target.audioUri);
      }
      commitDraft((prev) => {
        const filtered = prev.blocks.filter((b) => b.id !== blockId);
        return {
          ...prev,
          blocks: filtered.length > 0 ? filtered : [createEmptyBlock()],
        };
      });
    },
    [commitDraft]
  );

  const handleInsertDivider = () => {
    const newPara = createEmptyBlock();
    const newDiv = createEmptyBlock({ type: 'divider', text: '' });

    commitDraft((prev) => {
      const idx = activeBlock
        ? prev.blocks.findIndex((b) => b.id === activeBlock.id)
        : prev.blocks.length - 1;
      const insertAt = idx === -1 ? prev.blocks.length : idx + 1;
      const nextBlocks = [...prev.blocks];
      nextBlocks.splice(insertAt, 0, newDiv, newPara);
      return { ...prev, blocks: nextBlocks };
    });

    focusBlock(newPara.id);
  };

  const handleClearFormatting = () => {
    if (!activeBlock || isMediaOrDivider(activeBlock)) {
      return;
    }
    commitDraft((prev) => ({
      ...prev,
      blocks: prev.blocks.map((b) =>
        b.id === activeBlock.id
          ? {
              id: b.id,
              type: 'paragraph',
              text: b.text,
            }
          : b
      ),
    }));
  };

  const handleCanvasTap = () => {
    if (!draft) return;
    const last = draft.blocks[draft.blocks.length - 1];
    if (isMediaOrDivider(last)) {
      const added = createEmptyBlock();
      commitDraft((prev) => ({
        ...prev,
        blocks: [...prev.blocks, added],
      }));
      focusBlock(added.id);
    } else {
      focusBlock(last.id);
    }
  };

  if (!loadedNote || !draft) {
    return (
      <SafeAreaView
        style={[
          styles.loadingSafe,
          { backgroundColor: colors.background },
        ]}
      >
        <ActivityIndicator size="large" color={colors.accent} />
      </SafeAreaView>
    );
  }

  const { words } = countWords(draft.title, draft.blocks);
  const titleFontStyle = resolveFontStyle(draft.fontFamily, true, false);
  const tagColor = getTagColor(draft.colorTag, isDark);

  return (
    <SafeAreaView
      style={[styles.safe, { backgroundColor: colors.background }]}
      edges={['top', 'bottom']}
    >
      {/* Editor Header */}
      <View
        style={[
          styles.header,
          { borderBottomColor: colors.borderSubtle },
        ]}
      >
        <Pressable
          onPress={handleBack}
          style={styles.backBtn}
          hitSlop={8}
          accessibilityLabel="Save and go back"
        >
          <Ionicons name="chevron-back" size={22} color={colors.accent} />
          <Text style={[styles.backLabel, { color: colors.accent }]}>
            Notes
          </Text>
        </Pressable>

        <View style={styles.statusWrap}>
          {tagColor ? (
            <View style={[styles.headerTagDot, { backgroundColor: tagColor }]} />
          ) : null}
          <Text style={[styles.statusText, { color: colors.textMuted }]}>
            {saveState === 'saving' ? 'Saving...' : 'Saved'} · {words}{' '}
            {words === 1 ? 'word' : 'words'}
          </Text>
        </View>

        <View style={styles.headerActions}>
          <Pressable
            onPress={handleUndo}
            disabled={history.length === 0}
            hitSlop={8}
            style={{ opacity: history.length === 0 ? 0.35 : 1 }}
            accessibilityLabel="Undo"
          >
            <Ionicons name="arrow-undo-outline" size={20} color={colors.text} />
          </Pressable>

          <Pressable
            onPress={() =>
              commitDraft(
                (prev) => ({ ...prev, isPinned: !prev.isPinned }),
                false
              )
            }
            hitSlop={8}
            accessibilityLabel={draft.isPinned ? 'Unpin note' : 'Pin note'}
          >
            <Ionicons
              name={draft.isPinned ? 'pin' : 'pin-outline'}
              size={20}
              color={draft.isPinned ? colors.accent : colors.text}
            />
          </Pressable>

          <Pressable
            onPress={handleShare}
            hitSlop={8}
            accessibilityLabel="Share note"
          >
            <Ionicons name="share-outline" size={20} color={colors.text} />
          </Pressable>

          <Pressable
            onPress={handleDelete}
            hitSlop={8}
            accessibilityLabel="Delete note"
          >
            <Ionicons name="trash-outline" size={20} color={colors.danger} />
          </Pressable>
        </View>
      </View>

      {/* Main Editor + Keyboard-Aware Toolbar */}
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
        keyboardVerticalOffset={Platform.OS === 'ios' ? 6 : 0}
      >
        <ScrollView
          style={styles.flex}
          contentContainerStyle={styles.editorScroll}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <TextInput
            value={draft.title}
            onChangeText={(txt) =>
              commitDraft((prev) => ({ ...prev, title: txt }))
            }
            placeholder="Note Title"
            placeholderTextColor={colors.textMuted}
            multiline
            scrollEnabled={false}
            style={[
              styles.titleInput,
              titleFontStyle,
              { color: colors.text },
              Platform.OS === 'web' && ({ outlineWidth: 0 } as unknown as TextStyle),
            ]}
          />

          <View style={styles.blocksWrap}>
            {draft.blocks.map((block, index) => (
              <RichBlockRow
                key={block.id}
                block={block}
                index={index}
                numberedIndex={numberedIndices[index]}
                noteFontFamily={draft.fontFamily}
                noteFontSize={draft.fontSize}
                colors={colors}
                isActive={activeBlock?.id === block.id}
                registerRef={registerRef}
                onFocus={setActiveBlockId}
                onChangeText={handleBlockChangeText}
                onKeyPress={handleBlockKeyPress}
                onToggleCheck={handleToggleCheck}
                onDeleteDivider={handleDeleteDivider}
                onSaveAudio={handleSaveAudio}
                onUpdateAudioLabel={handleUpdateAudioLabel}
                onDeleteAudio={handleDeleteAudio}
                onUpdateImageCaption={handleUpdateImageCaption}
                onDeleteImage={handleDeleteImage}
              />
            ))}
          </View>

          <Pressable
            onPress={handleCanvasTap}
            style={styles.bottomTapSpacer}
          />
        </ScrollView>

        <EditorToolbar
          activeBlock={activeBlock}
          colors={colors}
          onOpenTypography={() => setTypographyOpen(true)}
          onInsertVoiceNote={handleInsertVoiceNote}
          onInsertImage={() => setImagePickerOpen(true)}
          onToggleStyle={handleToggleStyle}
          onToggleBlockType={handleToggleBlockType}
          onCycleAlign={handleCycleAlign}
          onInsertDivider={handleInsertDivider}
          onClearFormatting={handleClearFormatting}
        />
      </KeyboardAvoidingView>

      <TypographySheet
        visible={typographyOpen}
        onClose={() => setTypographyOpen(false)}
        colors={colors}
        noteFontFamily={draft.fontFamily}
        noteFontSize={draft.fontSize}
        noteColorTag={draft.colorTag}
        activeBlock={activeBlock}
        onChangeNoteFont={(fontFamily) =>
          commitDraft((prev) => ({
            ...prev,
            fontFamily,
            blocks: prev.blocks.map((b) => ({ ...b, fontFamily: undefined })),
          }))
        }
        onChangeNoteSize={(fontSize) =>
          commitDraft((prev) => ({
            ...prev,
            fontSize,
            blocks: prev.blocks.map((b) => ({ ...b, fontSize: undefined })),
          }))
        }
        onChangeBlockFont={(fontFamily) => {
          if (!activeBlock) return;
          commitDraft((prev) => ({
            ...prev,
            blocks: prev.blocks.map((b) =>
              b.id === activeBlock.id ? { ...b, fontFamily } : b
            ),
          }));
        }}
        onChangeBlockSize={(fontSize) => {
          if (!activeBlock) return;
          commitDraft((prev) => ({
            ...prev,
            blocks: prev.blocks.map((b) =>
              b.id === activeBlock.id ? { ...b, fontSize } : b
            ),
          }));
        }}
        onChangeColorTag={(colorTag) =>
          commitDraft((prev) => ({ ...prev, colorTag }), false)
        }
      />

      <ImagePickerSheet
        visible={imagePickerOpen}
        colors={colors}
        onClose={() => setImagePickerOpen(false)}
        onImagesPicked={handleImagesPicked}
      />

      <ConfirmDeleteModal
        visible={deleteModalOpen}
        noteTitle={draft.title}
        colors={colors}
        onCancel={() => setDeleteModalOpen(false)}
        onConfirm={handleConfirmDelete}
      />
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  safe: {
    flex: 1,
  },
  loadingSafe: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
  },
  backLabel: {
    fontSize: 16,
    fontWeight: '600',
  },
  statusWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  headerTagDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
  },
  statusText: {
    fontSize: 12,
    fontWeight: '500',
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  editorScroll: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 24,
  },
  titleInput: {
    fontSize: 27,
    lineHeight: 34,
    letterSpacing: -0.5,
    marginBottom: 14,
    paddingVertical: 0,
  },
  blocksWrap: {
    gap: 4,
  },
  bottomTapSpacer: {
    minHeight: 160,
    flex: 1,
  },
});
