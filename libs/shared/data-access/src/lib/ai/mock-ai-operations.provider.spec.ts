import { MediaItem } from '@ops/shared/domain';
import { createSeedMedia } from '../catalogue/seed-catalogue';
import { AGE_RATING_ORDER, detectGenres, expectedMinRating, hashString, jaccard, tokenSet } from './heuristics';
import { MockAiOperationsProvider, NEAR_DUPLICATE_THRESHOLD, SIMILARITY_THRESHOLD } from './mock-ai-operations.provider';

const base = (over: Partial<MediaItem> = {}): MediaItem => ({
  id: 'x1',
  type: 'MOVIE',
  title: 'Sample',
  shortSynopsis: 'A weary sheriff defends a frontier town from a band of outlaws.',
  longSynopsis: 'The sheriff rallies the townspeople as outlaws ride in from the desert and the saloon becomes a stronghold.',
  genres: ['Western'],
  subgenres: [],
  tags: ['frontier'],
  keywords: ['sheriff'],
  highlights: ['Great finale'],
  ageRating: 'PG',
  releaseYear: 1952,
  durationMinutes: 90,
  posterUrl: '/p.jpg',
  backdropUrl: '/b.jpg',
  workflowState: 'DRAFT',
  readinessScore: 80,
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...over,
});

describe('MockAiOperationsProvider', () => {
  const ai = new MockAiOperationsProvider();
  const fields = (r: { issues: { field: string }[] }): string[] => r.issues.map((i) => i.field);

  describe('generateMetadata', () => {
    const seed = { title: 'Dust Rider', type: 'MOVIE' as const, hints: 'A lone sheriff in the desert.' };

    it('reports the mock as its source', async () => {
      expect((await ai.generateMetadata(seed)).source).toBe('mock');
    });

    it('treats a missing tone as neutral, and tones deterministically change only the long synopsis', async () => {
      const neutral = await ai.generateMetadata(seed);
      expect(await ai.generateMetadata({ ...seed, tone: 'neutral' })).toEqual(neutral);
      const dramatic = await ai.generateMetadata({ ...seed, tone: 'dramatic' });
      expect(dramatic.longSynopsis).not.toBe(neutral.longSynopsis);
      expect(dramatic.longSynopsis.startsWith(neutral.longSynopsis)).toBe(true);
      expect(dramatic.shortSynopsis).toBe(neutral.shortSynopsis);
      expect(dramatic.genres).toEqual(neutral.genres);
      expect(await ai.generateMetadata({ ...seed, tone: 'dramatic' })).toEqual(dramatic);
      const playful = await ai.generateMetadata({ ...seed, tone: 'playful' });
      expect(playful.longSynopsis).not.toBe(dramatic.longSynopsis);
    });

    it('is deterministic', async () => {
      const input = { title: 'Ghost Ranch', type: 'MOVIE' as const, releaseYear: 1958, hints: 'A haunted ranch in the desert.' };
      expect(await ai.generateMetadata(input)).toEqual(await ai.generateMetadata(input));
    });

    it('does not touch the network, clock or randomness', async () => {
      const original = globalThis.fetch;
      const fetchSpy = jest.fn(() => Promise.reject(new Error('network')));
      globalThis.fetch = fetchSpy as unknown as typeof fetch;
      const random = jest.spyOn(Math, 'random');
      await ai.generateMetadata({ title: 'Anything', type: 'SERIES' });
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(random).not.toHaveBeenCalled();
      globalThis.fetch = original;
      random.mockRestore();
    });

    it('produces context-aware genres, rating and keywords', async () => {
      const r = await ai.generateMetadata({
        title: 'Night of the Creature',
        type: 'MOVIE',
        releaseYear: 1957,
        durationMinutes: 84,
        hints: 'A monster stalks a haunted lighthouse. Blood on the rocks.',
      });
      expect(r.genres[0]).toBe('Horror');
      expect(r.ageRating).toBe('R');
      expect(r.keywords).toEqual(expect.arrayContaining(['monster', 'haunted']));
      expect(r.tags).toContain('1950s');
      expect(r.longSynopsis).toContain('84 minutes');
      expect(r.highlights).toHaveLength(3);
      expect(r.confidence).toBeGreaterThan(0.5);
      expect(r.confidence).toBeLessThanOrEqual(0.95);
    });

    it('keeps the short synopsis within 300 characters', async () => {
      const r = await ai.generateMetadata({ title: 'T'.repeat(250), type: 'MOVIE' });
      expect(r.shortSynopsis.length).toBeLessThanOrEqual(300);
    });

    it('defaults to Drama with low confidence when nothing matches', async () => {
      const r = await ai.generateMetadata({ title: 'Zzz', type: 'MOVIE' });
      expect(r.genres).toEqual(['Drama']);
      expect(r.rationale).toContain('No genre cues');
      expect(r.confidence).toBe(0.5);
    });

    it('handles blank titles, missing years and series', async () => {
      const r = await ai.generateMetadata({ title: '   ', type: 'SERIES', releaseYear: 0 });
      expect(r.shortSynopsis).toContain('Untitled');
      expect(r.shortSynopsis).toContain('classic');
      expect(r.longSynopsis).toContain('multiple seasons');
    });

    it('rates family content G', async () => {
      expect((await ai.generateMetadata({ title: 'Puppet Pals', type: 'SERIES', hints: 'Children and puppets.' })).ageRating).toBe('G');
    });
  });

  describe('evaluateQuality', () => {
    it('gives a clean item a perfect score', async () => {
      const r = await ai.evaluateQuality(base(), []);
      expect(r).toMatchObject({ mediaId: 'x1', score: 100, issues: [], recommendedFixes: [] });
    });

    it('flags every missing field, including empty and null-ish values', async () => {
      const broken = base({
        shortSynopsis: '  ',
        longSynopsis: '',
        genres: [],
        ageRating: '',
        tags: [],
        keywords: [],
        highlights: [],
        posterUrl: '',
        backdropUrl: '',
        durationMinutes: 0,
      });
      const r = await ai.evaluateQuality(broken, []);
      expect(fields(r)).toEqual(
        expect.arrayContaining(['shortSynopsis', 'longSynopsis', 'genres', 'ageRating', 'tags', 'keywords', 'highlights', 'posterUrl', 'backdropUrl', 'durationMinutes']),
      );
      expect(r.score).toBeLessThan(40);
      expect(r.recommendedFixes.some((f) => f.field === 'genres' && f.suggestedValue !== undefined)).toBe(true);
    });

    it('survives corrupt data where lists or strings are undefined', async () => {
      const corrupt = { ...base(), genres: undefined, tags: undefined, shortSynopsis: undefined } as unknown as MediaItem;
      await expect(ai.evaluateQuality(corrupt, [])).resolves.toMatchObject({ mediaId: 'x1' });
    });

    it('tolerates a stripped-down item with no title', async () => {
      const r = await ai.evaluateQuality({ id: 'bare' } as MediaItem, []);
      expect(r.mediaId).toBe('bare');
      expect(r.score).toBeLessThan(100);
    });

    it('requires a season for a series', async () => {
      expect(fields(await ai.evaluateQuality(base({ type: 'SERIES', seasons: [] }), []))).toContain('seasons');
    });

    it('flags an unrecognised age rating', async () => {
      const r = await ai.evaluateQuality(base({ ageRating: 'XYZ' }), []);
      expect(r.issues.find((i) => i.field === 'ageRating')?.message).toContain('not a recognised');
    });

    describe('synopsis / genre mismatch', () => {
      it('flags a Western synopsis labelled Comedy', async () => {
        const r = await ai.evaluateQuality(base({ genres: ['Comedy'] }), []);
        expect(r.issues.find((i) => i.field === 'genres')?.message).toContain('Western');
      });

      it('accepts a matching genre case-insensitively', async () => {
        expect(fields(await ai.evaluateQuality(base({ genres: ['western'] }), []))).not.toContain('genres');
      });

      it('stays quiet when the synopsis has no recognisable cues', async () => {
        const r = await ai.evaluateQuality(base({ shortSynopsis: 'Something happens.', longSynopsis: 'Then more.', genres: ['Comedy'] }), []);
        expect(fields(r)).not.toContain('genres');
      });
    });

    describe('age rating mismatch', () => {
      it('flags a G rating on violent content', async () => {
        const r = await ai.evaluateQuality(base({ ageRating: 'G', shortSynopsis: 'A killer leaves blood across the frontier town.' }), []);
        expect(r.issues.find((i) => i.field === 'ageRating')).toMatchObject({ severity: 'HIGH' });
      });

      it('accepts a rating at or above the expectation', async () => {
        const r = await ai.evaluateQuality(base({ ageRating: 'TV-MA', shortSynopsis: 'A killer leaves blood across the town.' }), []);
        expect(fields(r)).not.toContain('ageRating');
      });

      it('flags an R rating on family animation', async () => {
        const r = await ai.evaluateQuality(
          base({ genres: ['Animation'], ageRating: 'R', shortSynopsis: 'An animated cartoon about playful pets.', longSynopsis: 'Cartoon antics for children.' }),
          [],
        );
        expect(r.issues.find((i) => i.field === 'ageRating')?.message).toContain('unusual');
      });
    });

    describe('spoilers', () => {
      it.each(['dies', 'turns out', 'twist ending', 'the killer is', 'in the end'])('flags "%s"', async (phrase) => {
        const r = await ai.evaluateQuality(base({ longSynopsis: `The sheriff rides out and ${phrase} the saloon town.` }), []);
        expect(r.issues.some((i) => i.field === 'longSynopsis' && i.message.includes('spoiler'))).toBe(true);
      });

      it('does not flag ordinary words', async () => {
        expect(fields(await ai.evaluateQuality(base(), []))).not.toContain('longSynopsis');
      });
    });

    describe('description similarity', () => {
      const twin = (over: Partial<MediaItem> = {}): MediaItem => base({ id: 'x2', title: 'Twin', ...over });

      it('flags a near-duplicate as HIGH and names it', async () => {
        const r = await ai.evaluateQuality(base(), [twin()]);
        expect(r.issues.find((i) => i.message.includes('similar'))).toMatchObject({ severity: 'HIGH' });
        expect(r.issues.some((i) => i.message.includes('"Twin"'))).toBe(true);
      });

      it('ignores the item itself in the corpus', async () => {
        expect((await ai.evaluateQuality(base(), [base()])).issues).toEqual([]);
      });

      it('ignores an empty corpus and unrelated descriptions', async () => {
        expect((await ai.evaluateQuality(base(), [])).issues).toEqual([]);
        const other = twin({ shortSynopsis: 'Robots explore a distant galaxy.', longSynopsis: 'A spaceship crew finds an alien laboratory.' });
        expect(fields(await ai.evaluateQuality(base(), [other]))).not.toContain('longSynopsis');
      });

      it('skips descriptions too short to compare', async () => {
        const tiny = base({ shortSynopsis: 'Short.', longSynopsis: 'Brief.' });
        expect(fields(await ai.evaluateQuality(tiny, [twin({ shortSynopsis: 'Short.', longSynopsis: 'Brief.' })]))).not.toContain('longSynopsis');
      });

      it('exposes sane thresholds', () => {
        expect(SIMILARITY_THRESHOLD).toBeLessThan(NEAR_DUPLICATE_THRESHOLD);
      });
    });

    it('clamps the score at 0', async () => {
      const wreck = base({ shortSynopsis: '', longSynopsis: '', genres: [], ageRating: '', tags: [], keywords: [], highlights: [], posterUrl: '', backdropUrl: '', durationMinutes: 0, type: 'SERIES' });
      expect((await ai.evaluateQuality(wreck, [])).score).toBe(0);
    });

    it('is deterministic and does not mutate its inputs', async () => {
      const item = base({ genres: ['Comedy'] });
      const corpus = [base({ id: 'x2' })];
      const snapshot = JSON.stringify([item, corpus]);
      const a = await ai.evaluateQuality(item, corpus);
      expect(await ai.evaluateQuality(item, corpus)).toEqual(a);
      expect(JSON.stringify([item, corpus])).toBe(snapshot);
    });

    it('finds the seeded flaws in the demo catalogue', async () => {
      const seed = createSeedMedia();
      const flawed = seed.find((m) => m.id === 'm-009');
      if (!flawed) throw new Error('seed missing m-009');
      const r = await ai.evaluateQuality(flawed, seed);
      expect(r.score).toBeLessThan(100);
    });
  });
});

describe('heuristics', () => {
  it('tokenises, dropping stop words and short tokens', () => {
    expect([...tokenSet('The Quick brown fox, of 42 ox')]).toEqual(['quick', 'brown', 'fox']);
  });

  it('computes Jaccard with empty and identical sets', () => {
    expect(jaccard(new Set(), new Set(['a']))).toBe(0);
    expect(jaccard(new Set(['a', 'b']), new Set(['a', 'b']))).toBe(1);
    expect(jaccard(new Set(['a', 'b']), new Set(['b', 'c']))).toBeCloseTo(1 / 3);
  });

  it('hashes stably', () => {
    expect(hashString('abc')).toBe(hashString('abc'));
    expect(hashString('abc')).not.toBe(hashString('abd'));
  });

  it('detects genres strongest first and ranks ratings', () => {
    expect(detectGenres('a ghost and a haunted monster in space')[0].genre).toBe('Horror');
    expect(detectGenres('')).toEqual([]);
    expect(expectedMinRating([], 'explicit scenes')).toBe('TV-MA');
    expect(expectedMinRating(['Family'], 'a gentle day')).toBe(AGE_RATING_ORDER[0]);
  });
});
