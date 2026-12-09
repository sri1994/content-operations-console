import { MediaItem } from './media-item';

export interface NavCommand {
  kind: 'command';
  id: string;
  label: string;
  path: string;
}

export interface MediaResult {
  kind: 'media';
  item: MediaItem;
}

export type PaletteResult = MediaResult | NavCommand;

export const NAV_COMMANDS: readonly NavCommand[] = [
  { kind: 'command', id: 'nav-dashboard', label: 'Go to Dashboard', path: '/' },
  { kind: 'command', id: 'nav-catalogue', label: 'Go to Catalogue', path: '/catalogue' },
  { kind: 'command', id: 'nav-workflow', label: 'Go to Workflow', path: '/workflow' },
  { kind: 'command', id: 'nav-ai-studio', label: 'Go to AI Studio', path: '/ai-studio' },
  { kind: 'command', id: 'nav-home-builder', label: 'Go to Home Builder', path: '/home-builder' },
];

export const DEFAULT_MEDIA_RESULT_LIMIT = 8;

/** Lower is better; `null` means no match. Title matches always outrank other fields. */
function rank(item: MediaItem, q: string): number | null {
  const title = item.title.toLowerCase();
  if (title === q) return 0;
  if (title.startsWith(q)) return 1;
  if (title.split(/\s+/).some((w) => w.startsWith(q))) return 2;
  if (title.includes(q)) return 3;
  const lists = [...item.genres, ...item.tags, ...item.keywords];
  if (lists.some((s) => s.toLowerCase().includes(q))) return 4;
  if (item.shortSynopsis.toLowerCase().includes(q)) return 5;
  return null;
}

/**
 * Command palette results: ranked media (capped at `limit`) followed by matching navigation commands.
 * A blank query returns only the navigation commands.
 */
export function searchCommands(
  items: readonly MediaItem[],
  query: string,
  limit: number = DEFAULT_MEDIA_RESULT_LIMIT,
): PaletteResult[] {
  const q = query.trim().toLowerCase();
  if (q === '') return [...NAV_COMMANDS];
  const media = items
    .map((item, index) => ({ item, index, score: rank(item, q) }))
    .filter((m): m is { item: MediaItem; index: number; score: number } => m.score !== null)
    // Stable: equal ranks keep catalogue order.
    .sort((a, b) => a.score - b.score || a.index - b.index)
    .slice(0, Math.max(0, limit))
    .map((m): MediaResult => ({ kind: 'media', item: m.item }));
  const commands = NAV_COMMANDS.filter((c) => c.label.toLowerCase().includes(q));
  return [...media, ...commands];
}
