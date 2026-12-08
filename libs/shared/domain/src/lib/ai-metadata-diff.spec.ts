import { AiMetadataSuggestion } from './ai';
import {
  AI_METADATA_FIELD_KEYS,
  AiMetadataCurrent,
  buildDiff,
  normalizeValue,
  parseListText,
  patchSize,
  resolvePatch,
} from './ai-metadata-diff';

const suggestion: AiMetadataSuggestion = {
  shortSynopsis: 'Short new.',
  longSynopsis: 'Long new.',
  genres: ['Drama', 'Thriller'],
  subgenres: ['Noir'],
  tags: ['a', 'b'],
  keywords: ['k'],
  highlights: ['h'],
  ageRating: '16+',
  rationale: 'r',
  confidence: 0.8,
};
const current: AiMetadataCurrent = {
  shortSynopsis: 'Short old.',
  longSynopsis: 'Long new.',
  genres: ['Drama'],
  subgenres: [],
  tags: ['a', 'b'],
  keywords: [],
  highlights: [],
  ageRating: '12+',
};

describe('ai-metadata-diff', () => {
  describe('parseListText / normalizeValue', () => {
    it('splits on newlines and commas, trims, drops blanks and duplicates', () => {
      expect(parseListText(' a, b\n\n a ,c ,, ')).toEqual(['a', 'b', 'c']);
    });
    it('normalises lists and text, and tolerates wrong shapes', () => {
      expect(normalizeValue('list', [' x ', '', 'x', 3 as unknown as string])).toEqual(['x']);
      expect(normalizeValue('list', 'p, q')).toEqual(['p', 'q']);
      expect(normalizeValue('list', null)).toEqual([]);
      expect(normalizeValue('text', '  hi ')).toBe('hi');
      expect(normalizeValue('rating', undefined)).toBe('');
    });
  });

  describe('buildDiff', () => {
    it('returns the eight fields in order', () => {
      expect(buildDiff(current, suggestion).map((d) => d.key)).toEqual([...AI_METADATA_FIELD_KEYS]);
    });
    it('marks only differing fields as changed', () => {
      const changed = buildDiff(current, suggestion).filter((d) => d.changed).map((d) => d.key);
      expect(changed).toEqual(['shortSynopsis', 'genres', 'subgenres', 'keywords', 'highlights', 'ageRating']);
    });
    it('treats an empty or missing current value as a change', () => {
      const d = buildDiff({}, suggestion);
      expect(d.every((x) => x.changed)).toBe(true);
      expect(d[0].current).toBe('');
      expect(d[2].current).toEqual([]);
    });
    it('is order-sensitive for lists', () => {
      const d = buildDiff({ ...current, tags: ['b', 'a'] }, suggestion).find((x) => x.key === 'tags');
      expect(d?.changed).toBe(true);
    });
  });

  describe('resolvePatch', () => {
    const diffs = buildDiff(current, suggestion);

    it('is empty when nothing was decided', () => {
      expect(resolvePatch(diffs, {})).toEqual({});
    });
    it('includes only accepted fields, omitting pending and rejected', () => {
      const patch = resolvePatch(diffs, {
        shortSynopsis: { status: 'accepted' },
        genres: { status: 'rejected' },
        ageRating: { status: 'accepted' },
      });
      expect(patch).toEqual({ shortSynopsis: 'Short new.', ageRating: '16+' });
      expect(patchSize(patch)).toBe(2);
    });
    it('uses the edited value, normalised', () => {
      const patch = resolvePatch(diffs, { genres: { status: 'edited', edited: ' Comedy , Comedy,\nDrama ' } });
      expect(patch).toEqual({ genres: ['Comedy', 'Drama'] });
    });
    it('ignores an edit that is empty or equals the current value', () => {
      expect(resolvePatch(diffs, { genres: { status: 'edited', edited: '  ' } })).toEqual({});
      expect(resolvePatch(diffs, { genres: { status: 'edited', edited: ['Drama'] } })).toEqual({});
    });
    it('never includes an unchanged field, even when accepted', () => {
      expect(resolvePatch(diffs, { tags: { status: 'accepted' }, longSynopsis: { status: 'accepted' } })).toEqual({});
    });
    it('ignores an edited status that carries no value', () => {
      expect(resolvePatch(diffs, { genres: { status: 'edited' } })).toEqual({});
    });
  });
});
