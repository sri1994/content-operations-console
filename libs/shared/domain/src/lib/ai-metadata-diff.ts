import { AiMetadataSuggestion, MetadataFieldValue } from './ai';

export const AI_METADATA_FIELD_KEYS = [
  'shortSynopsis',
  'longSynopsis',
  'genres',
  'subgenres',
  'tags',
  'keywords',
  'highlights',
  'ageRating',
] as const;
export type AiMetadataFieldKey = (typeof AI_METADATA_FIELD_KEYS)[number];

/** `text` and `rating` hold a string, `list` holds a string array. */
export type AiMetadataFieldKind = 'text' | 'list' | 'rating';

export interface AiMetadataFieldDef {
  key: AiMetadataFieldKey;
  label: string;
  kind: AiMetadataFieldKind;
}

export const AI_METADATA_FIELDS: readonly AiMetadataFieldDef[] = [
  { key: 'shortSynopsis', label: 'Short synopsis', kind: 'text' },
  { key: 'longSynopsis', label: 'Long synopsis', kind: 'text' },
  { key: 'genres', label: 'Genres', kind: 'list' },
  { key: 'subgenres', label: 'Subgenres', kind: 'list' },
  { key: 'tags', label: 'Tags', kind: 'list' },
  { key: 'keywords', label: 'Keywords', kind: 'list' },
  { key: 'highlights', label: 'Content highlights', kind: 'list' },
  { key: 'ageRating', label: 'Age rating', kind: 'rating' },
];

/** The editor's current values. Missing or malformed entries are treated as empty. */
export type AiMetadataCurrent = Partial<Record<AiMetadataFieldKey, MetadataFieldValue | null>>;

/** Only the fields the editor chose to change. */
export type AiMetadataPatch = Partial<Pick<AiMetadataSuggestion, AiMetadataFieldKey>>;

export type FieldDecisionStatus = 'pending' | 'accepted' | 'edited' | 'rejected';

export interface FieldDecision {
  status: FieldDecisionStatus;
  /** Only used when `status` is `edited`. */
  edited?: MetadataFieldValue;
}

export interface FieldDiff {
  key: AiMetadataFieldKey;
  label: string;
  kind: AiMetadataFieldKind;
  current: MetadataFieldValue;
  suggested: MetadataFieldValue;
  /** False when the suggestion equals the current value: nothing to accept. */
  changed: boolean;
}

export type AiMetadataDecisions = Readonly<Partial<Record<AiMetadataFieldKey, FieldDecision>>>;

const unique = (values: readonly string[]): string[] => [...new Set(values)];

/** Splits editor text on newlines and commas, trims, drops blanks and duplicates. */
export function parseListText(text: string): string[] {
  return unique(
    text
      .split(/[\n,]/)
      .map((s) => s.trim())
      .filter((s) => s !== ''),
  );
}

/** Trims text, and trims, drops blanks and dedupes lists. Wrong-shaped values become empty. */
export function normalizeValue(kind: AiMetadataFieldKind, value: unknown): MetadataFieldValue {
  if (kind === 'list') {
    if (typeof value === 'string') return parseListText(value);
    if (!Array.isArray(value)) return [];
    return unique(value.filter((v): v is string => typeof v === 'string').map((s) => s.trim()).filter((s) => s !== ''));
  }
  return typeof value === 'string' ? value.trim() : '';
}

const sameValue = (a: MetadataFieldValue, b: MetadataFieldValue): boolean =>
  Array.isArray(a) && Array.isArray(b) ? a.length === b.length && a.every((v, i) => v === b[i]) : a === b;

export function buildDiff(current: AiMetadataCurrent, suggestion: AiMetadataSuggestion): FieldDiff[] {
  return AI_METADATA_FIELDS.map(({ key, label, kind }) => {
    const cur = normalizeValue(kind, current[key]);
    const sug = normalizeValue(kind, suggestion[key]);
    return { key, label, kind, current: cur, suggested: sug, changed: !sameValue(cur, sug) };
  });
}

const hasContent = (v: MetadataFieldValue): boolean => (Array.isArray(v) ? v.length > 0 : v !== '');

/**
 * The values to write to the draft. Only `accepted` and `edited` fields are included, so
 * `pending` and `rejected` fields leave their form controls untouched. An unchanged field is
 * never included, and neither is an edit that normalises to nothing.
 */
export function resolvePatch(diffs: readonly FieldDiff[], decisions: AiMetadataDecisions): AiMetadataPatch {
  const patch: Record<string, MetadataFieldValue> = {};
  for (const d of diffs) {
    const decision = decisions[d.key];
    if (!decision || !d.changed) continue;
    if (decision.status === 'accepted') {
      patch[d.key] = d.suggested;
    } else if (decision.status === 'edited' && decision.edited !== undefined) {
      const value = normalizeValue(d.kind, decision.edited);
      if (hasContent(value) && !sameValue(value, d.current)) patch[d.key] = value;
    }
  }
  return patch as AiMetadataPatch;
}

/** Fields that would be written, for the "Apply selected (n)" count. */
export const patchSize = (patch: AiMetadataPatch): number => Object.keys(patch).length;
