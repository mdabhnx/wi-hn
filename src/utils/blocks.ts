import type { NoteBlock } from '@/types/note';

let idCounter = 0;

export function generateBlockId(): string {
  idCounter += 1;
  return `blk_${Date.now().toString(36)}_${idCounter.toString(36)}_${Math.random().toString(36).slice(2, 6)}`;
}

export function createEmptyBlock(
  overrides: Partial<NoteBlock> = {}
): NoteBlock {
  return {
    id: generateBlockId(),
    type: 'paragraph',
    text: '',
    ...overrides,
  };
}

export function parseBlocksJson(raw: string): NoteBlock[] {
  try {
    const parsed = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.length > 0) {
      return parsed;
    }
  } catch {
    // Fallback if malformed JSON
  }
  return [createEmptyBlock()];
}

export function formatDurationMs(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSeconds / 60);
  const secs = totalSeconds % 60;
  return `${mins}:${secs.toString().padStart(2, '0')}`;
}

export function blocksToPlainText(blocks: NoteBlock[]): string {
  const lines: string[] = [];
  let numberedIndex = 0;

  for (const block of blocks) {
    if (block.type === 'divider') {
      numberedIndex = 0;
      lines.push('---');
      continue;
    }

    if (block.type === 'audio') {
      numberedIndex = 0;
      const dur = block.audioDurationMs
        ? ` · ${formatDurationMs(block.audioDurationMs)}`
        : '';
      const label = block.text.trim() ? `${block.text.trim()}` : 'Voice Note';
      lines.push(`[${label}${dur}]`);
      continue;
    }

    if (block.type === 'image') {
      numberedIndex = 0;
      const caption = block.text.trim();
      lines.push(caption ? `[Photo: ${caption}]` : '[Photo]');
      continue;
    }

    if (block.type === 'numbered') {
      numberedIndex += 1;
    } else {
      numberedIndex = 0;
    }

    const trimmed = block.text.trim();
    if (!trimmed) continue;

    switch (block.type) {
      case 'bullet':
        lines.push(`• ${block.text}`);
        break;
      case 'numbered':
        lines.push(`${numberedIndex}. ${block.text}`);
        break;
      case 'checklist':
        lines.push(`${block.checked ? '[x]' : '[ ]'} ${block.text}`);
        break;
      case 'quote':
        lines.push(`"${block.text}"`);
        break;
      default:
        lines.push(block.text);
        break;
    }
  }

  return lines.join('\n').trim();
}

export function countWords(title: string, blocks: NoteBlock[]): { words: number; chars: number } {
  const textParts = [
    title,
    ...blocks
      .filter(
        (b) => b.type !== 'divider' && b.type !== 'audio' && b.type !== 'image'
      )
      .map((b) => b.text),
  ];
  const combined = textParts.join(' ').trim();
  const words = combined ? combined.split(/\s+/).filter(Boolean).length : 0;
  const chars = textParts.join('').length;
  return { words, chars };
}

export function formatRelativeTime(timestamp: number): string {
  const now = Date.now();
  const diffMs = Math.max(0, now - timestamp);
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHr = Math.floor(diffMin / 60);
  const diffDay = Math.floor(diffHr / 24);

  if (diffSec < 45) return 'Just now';
  if (diffMin < 60) return `${diffMin}m ago`;
  if (diffHr < 24) return `${diffHr}h ago`;
  if (diffDay === 1) return 'Yesterday';
  if (diffDay < 7) return `${diffDay}d ago`;

  const date = new Date(timestamp);
  return date.toLocaleDateString(undefined, {
    month: 'short',
    day: 'numeric',
    year: date.getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined,
  });
}
