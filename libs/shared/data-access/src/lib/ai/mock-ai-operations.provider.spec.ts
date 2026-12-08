import { Episode, MediaItem, QUALITY_DIMENSIONS, QualityIssue, Season, scoreIssues } from '@ops/shared/domain';
import { createSeedMedia } from '../catalogue/seed-catalogue';
import { AGE_RATING_ORDER, detectGenres, expectedMinRating, hashString, jaccard, tokenSet } from './heuristics';
import { MockAiOperationsProvider, NEAR_DUPLICATE_THRESHOLD, SIMILARITY_THRESHOLD } from './mock-ai-operations.provider';

const base = (over: Partial<MediaItem> = {}): MediaItem => ({
  id: 'x1',
  type: 'MOVIE',
  title: 'Sample',
  shortSynopsis: 'A weary sheriff defends a frontier town from a band of outlaws.',
  longSynopsis:
    'The sheriff rallies the townspeople as outlaws ride in from the desert and the saloon becomes a stronghold, while a storm gathers over the dusty frontier.',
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
      expect(r.dimensions.find((d) => d.dimension === 'COMPLETENESS')?.score).toBe(0);
      expect(r.score).toBeLessThan(80);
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
        const r = await ai.evaluateQuality(tiny, [twin({ shortSynopsis: 'Short.', longSynopsis: 'Brief.' })]);
        expect(r.issues.some((i) => i.dimension === 'SIMILARITY')).toBe(false);
      });

      it('exposes sane thresholds', () => {
        expect(SIMILARITY_THRESHOLD).toBeLessThan(NEAR_DUPLICATE_THRESHOLD);
      });
    });

    it('clamps a dimension at 0 and keeps the other dimensions intact', async () => {
      const wreck = base({ shortSynopsis: '', longSynopsis: '', genres: [], ageRating: '', tags: [], keywords: [], highlights: [], posterUrl: '', backdropUrl: '', durationMinutes: 0, type: 'SERIES' });
      const r = await ai.evaluateQuality(wreck, []);
      expect(r.dimensions.find((d) => d.dimension === 'COMPLETENESS')?.score).toBe(0);
      expect(r.dimensions.filter((d) => d.dimension !== 'COMPLETENESS').every((d) => d.score === 100)).toBe(true);
      expect(r.score).toBe(70);
    });

    it('is deterministic and does not mutate its inputs', async () => {
      const item = base({ genres: ['Comedy'] });
      const corpus = [base({ id: 'x2' })];
      const snapshot = JSON.stringify([item, corpus]);
      const a = await ai.evaluateQuality(item, corpus);
      expect(await ai.evaluateQuality(item, corpus)).toEqual(a);
      expect(JSON.stringify([item, corpus])).toBe(snapshot);
    });

    describe('report shape', () => {
      it('gives each issue a unique id, a dimension and a plain-English explanation', async () => {
        const r = await ai.evaluateQuality(base({ shortSynopsis: '', tags: [], keywords: [] }), []);
        const ids = r.issues.map((i) => i.id);
        expect(new Set(ids).size).toBe(ids.length);
        expect(r.issues.length).toBeGreaterThan(2);
        for (const i of r.issues) {
          expect(QUALITY_DIMENSIONS).toContain(i.dimension);
          expect(i.explanation.length).toBeGreaterThan(20);
        }
      });

      it('links every fix to an issue, in order, and marks the source', async () => {
        const r = await ai.evaluateQuality(base({ tags: [], posterUrl: '' }), []);
        expect(r.source).toBe('mock');
        expect(r.recommendedFixes.map((f) => f.issueId)).toEqual(r.issues.map((i) => i.id));
      });

      it('reports all five dimensions and a score that matches the rubric', async () => {
        const r = await ai.evaluateQuality(base({ tags: [] }), []);
        expect(r.dimensions.map((d) => d.dimension)).toEqual([...QUALITY_DIMENSIONS]);
        expect(r.score).toBe(scoreIssues(r.issues).score);
        expect(r.score).toBe(97); // one LOW completeness issue: 90 * 30% + 70
      });

      it('offers manual-only fixes (no value) for images, seasons and duration', async () => {
        const r = await ai.evaluateQuality(base({ posterUrl: '', type: 'SERIES', seasons: [] }), []);
        for (const field of ['posterUrl', 'seasons']) {
          const fix = r.recommendedFixes.find((f) => f.field === field);
          expect(fix).toBeDefined();
          expect(fix?.suggestedValue).toBeUndefined();
        }
      });
    });

    describe('completeness: episodes', () => {
      const ep = (n: number, synopsis: string): Episode => ({ id: `e${n}`, episodeNumber: n, title: `Ep ${n}`, synopsis, durationMinutes: 40, airDate: '2020-01-01' });
      const series = (seasons: Season[]): MediaItem => base({ type: 'SERIES', seasons });

      it('flags a season with no episodes', async () => {
        const r = await ai.evaluateQuality(series([{ id: 's1', seasonNumber: 1, title: 'S1', episodes: [] }]), []);
        const issue = r.issues.find((i) => i.field === 'seasons');
        expect(issue).toMatchObject({ dimension: 'COMPLETENESS', severity: 'MEDIUM' });
        expect(issue?.message).toContain('no episodes');
      });

      it('flags episodes without a synopsis, counting them', async () => {
        const r = await ai.evaluateQuality(series([{ id: 's1', seasonNumber: 1, title: 'S1', episodes: [ep(1, ''), ep(2, 'Fine.'), ep(3, '  ')] }]), []);
        expect(r.issues.find((i) => i.field === 'seasons')?.message).toContain('2 episode(s)');
      });

      it('is quiet when every episode is described', async () => {
        const r = await ai.evaluateQuality(series([{ id: 's1', seasonNumber: 1, title: 'S1', episodes: [ep(1, 'One.'), ep(2, 'Two.')] }]), []);
        expect(fields(r)).not.toContain('seasons');
      });

      it('tolerates a season whose episodes list is missing', async () => {
        const bad = { id: 's1', seasonNumber: 1, title: 'S1' } as unknown as Season;
        await expect(ai.evaluateQuality(series([bad]), [])).resolves.toMatchObject({ mediaId: 'x1' });
      });
    });

    describe('copy quality', () => {
      const copy = async (over: Partial<MediaItem>): Promise<QualityIssue[]> =>
        (await ai.evaluateQuality(base(over), [])).issues.filter((i) => i.dimension === 'COPY');

      it('is quiet for well-written copy', async () => {
        expect(await copy({})).toEqual([]);
      });

      it('flags a too-short short synopsis, at the boundary', async () => {
        expect((await copy({ shortSynopsis: 'x'.repeat(39) }))[0]).toMatchObject({ field: 'shortSynopsis', severity: 'MEDIUM' });
        expect(await copy({ shortSynopsis: 'y'.repeat(40) })).toEqual([]);
      });

      it('flags a too-short long synopsis', async () => {
        const issues = await copy({ longSynopsis: 'Outlaws ride in from the desert.' });
        expect(issues[0]).toMatchObject({ field: 'longSynopsis', severity: 'LOW' });
      });

      it('flags a repeated sentence and its fix removes it', async () => {
        const item = base({ longSynopsis: 'The sheriff stands alone against the gang of outlaws. The sheriff stands alone against the gang of outlaws! A storm closes in over the frontier town.' });
        const r = await ai.evaluateQuality(item, []);
        const issue = r.issues.find((i) => i.message.includes('repeated'));
        expect(issue).toBeDefined();
        const fix = r.recommendedFixes.find((f) => f.issueId === issue?.id);
        expect(fix?.suggestedValue).toBe('The sheriff stands alone against the gang of outlaws. A storm closes in over the frontier town.');
      });

      it('flags a word used too often, with no automatic fix', async () => {
        const item = base({ longSynopsis: 'Danger follows danger as danger grows, and the sheriff meets danger at every turn across the frontier town.' });
        const r = await ai.evaluateQuality(item, []);
        const issue = r.issues.find((i) => i.message.includes('"danger"'));
        expect(issue?.severity).toBe('LOW');
        expect(r.recommendedFixes.find((f) => f.issueId === issue?.id)?.suggestedValue).toBeUndefined();
      });

      it.each(['This is a story about a sheriff who defends a town.', 'Follows a sheriff as he defends a town from outlaws.', 'A story of a sheriff defending a frontier town.'])(
        'flags the weak opener "%s"',
        async (shortSynopsis) => {
          expect((await copy({ shortSynopsis })).some((i) => i.message.includes('weak hook'))).toBe(true);
        },
      );

      it('flags a passive opening and offers no automatic fix', async () => {
        const r = await ai.evaluateQuality(base({ shortSynopsis: 'The town was taken by outlaws and the sheriff must fight back.' }), []);
        const issue = r.issues.find((i) => i.message.includes('passive'));
        expect(issue).toBeDefined();
        expect(r.recommendedFixes.find((f) => f.issueId === issue?.id)?.suggestedValue).toBeUndefined();
      });

      it('does not call an active opening passive', async () => {
        expect((await copy({ shortSynopsis: 'A weary sheriff defends a frontier town from a band of outlaws.' })).length).toBe(0);
      });
    });

    describe('consistency: dark content', () => {
      it('flags Horror-style violence under a PG rating as HIGH with a plain explanation', async () => {
        const item = base({ ageRating: 'PG', genres: ['Horror'], shortSynopsis: 'A killer stalks the frontier town, leaving blood on every door.' });
        const issue = (await ai.evaluateQuality(item, [])).issues.find((i) => i.field === 'ageRating');
        expect(issue).toMatchObject({ dimension: 'CONSISTENCY', severity: 'HIGH' });
        expect(issue?.explanation).toContain('killer');
      });

      it('flags Crime violence under a G rating', async () => {
        const item = base({ ageRating: 'G', genres: ['Crime'], shortSynopsis: 'A detective hunts a murderer who leaves a trail of blood.' });
        expect((await ai.evaluateQuality(item, [])).issues.some((i) => i.field === 'ageRating' && i.severity === 'HIGH')).toBe(true);
      });

      it('flags a G rating on a PG-13 genre even without violent words', async () => {
        const item = base({ ageRating: 'G', genres: ['Thriller'], shortSynopsis: 'A spy follows a conspiracy across the frontier.' });
        expect((await ai.evaluateQuality(item, [])).issues.some((i) => i.field === 'ageRating')).toBe(true);
      });

      it('accepts the same content at the matching rating', async () => {
        const item = base({ ageRating: 'R', genres: ['Horror'], shortSynopsis: 'A killer stalks the frontier town, leaving blood on every door.' });
        expect(fields(await ai.evaluateQuality(item, []))).not.toContain('ageRating');
      });

      it('flags Comedy paired with a dark thriller synopsis, once, and offers the detected genres', async () => {
        const item = base({
          genres: ['Comedy'],
          ageRating: 'R',
          shortSynopsis: 'A serial killer hunts hostages through a haunted manor.',
          longSynopsis: 'A masked killer kidnaps hostages and the detective races to stop the murder before dawn breaks over the manor.',
        });
        const r = await ai.evaluateQuality(item, []);
        const genreIssues = r.issues.filter((i) => i.field === 'genres');
        expect(genreIssues).toHaveLength(1);
        expect(genreIssues[0].message).toContain('Labelled Comedy');
        const fix = r.recommendedFixes.find((f) => f.issueId === genreIssues[0].id);
        expect(Array.isArray(fix?.suggestedValue)).toBe(true);
        expect(fix?.suggestedValue).not.toContain('Comedy');
      });

      it('does not flag a dark comedy that has comedic cues', async () => {
        const item = base({
          genres: ['Comedy'],
          ageRating: 'R',
          shortSynopsis: 'A bumbling killer causes hilarious antics at a murder mystery party.',
          longSynopsis: 'Slapstick chaos follows when a clumsy killer ruins the murder plot, and the guests laugh through the blood-red mess.',
        });
        expect(fields(await ai.evaluateQuality(item, []))).not.toContain('genres');
      });
    });

    describe('spoiler phrases', () => {
      it.each(['dies at the end', 'is revealed to be the killer', 'the final betrayal', 'turns out to be a ghost', 'the twist is that he is dead', 'was the killer all along'])(
        'flags "%s"',
        async (phrase) => {
          const r = await ai.evaluateQuality(base({ longSynopsis: `The sheriff holds the town together until it all comes down, and the hero ${phrase} before the credits roll over the desert.` }), []);
          expect(r.issues.some((i) => i.dimension === 'SPOILER' && i.field === 'longSynopsis')).toBe(true);
        },
      );

      it('flags a spoiler in the short synopsis too', async () => {
        const r = await ai.evaluateQuality(base({ shortSynopsis: 'A sheriff defends a town, then the mayor is revealed to be the killer.' }), []);
        expect(r.issues.some((i) => i.dimension === 'SPOILER' && i.field === 'shortSynopsis')).toBe(true);
      });

      it('does not flag innocent uses of nearby words', async () => {
        const r = await ai.evaluateQuality(base({ longSynopsis: 'The sheriff rallies a never-ending parade of townspeople as outlaws ride in from the desert and the saloon becomes a stronghold.' }), []);
        expect(r.issues.filter((i) => i.dimension === 'SPOILER')).toEqual([]);
      });

      it('the fix removes only the spoiling sentence', async () => {
        const item = base({ longSynopsis: 'A weary sheriff defends the frontier town. The mayor is revealed to be the killer. A storm gathers over the dusty desert road.' });
        const r = await ai.evaluateQuality(item, []);
        const issue = r.issues.find((i) => i.dimension === 'SPOILER');
        const fix = r.recommendedFixes.find((f) => f.issueId === issue?.id);
        expect(fix?.suggestedValue).toBe('A weary sheriff defends the frontier town. A storm gathers over the dusty desert road.');
      });

      it('offers no value when the spoiler is the whole synopsis', async () => {
        const r = await ai.evaluateQuality(base({ longSynopsis: 'The mayor is revealed to be the killer.' }), []);
        const issue = r.issues.find((i) => i.dimension === 'SPOILER');
        expect(r.recommendedFixes.find((f) => f.issueId === issue?.id)?.suggestedValue).toBeUndefined();
      });
    });

    describe('similarity scoring boundaries', () => {
      const WORDS = ['alpha', 'bravo', 'charlie', 'delta', 'echo', 'foxtrot', 'golf', 'hotel', 'india', 'juliet', 'kilo', 'lima', 'mike', 'november'];
      /** Items whose token sets overlap by `shared` of `size` words, so Jaccard is shared / (2 * size - shared). */
      const pair = (size: number, shared: number): [MediaItem, MediaItem] => {
        const mine = WORDS.slice(0, size);
        const theirs = [...WORDS.slice(0, shared), ...WORDS.slice(size, size + (size - shared))];
        const mk = (id: string, words: string[]): MediaItem => base({ id, title: id, shortSynopsis: '', longSynopsis: words.join(' ') });
        return [mk('mine', mine), mk('theirs', theirs)];
      };
      const sim = async (a: MediaItem, b: MediaItem): Promise<QualityIssue | undefined> =>
        (await ai.evaluateQuality(a, [b])).issues.find((i) => i.dimension === 'SIMILARITY');

      it('computes the expected Jaccard values', () => {
        const [a, b] = pair(8, 6);
        expect(jaccard(tokenSet(a.longSynopsis), tokenSet(b.longSynopsis))).toBeCloseTo(0.6);
        const [c, d] = pair(9, 8);
        expect(jaccard(tokenSet(c.longSynopsis), tokenSet(d.longSynopsis))).toBeCloseTo(0.8);
      });

      it('does not flag just below the threshold (0.45)', async () => {
        expect(await sim(...pair(8, 5))).toBeUndefined();
      });

      it('flags exactly at 0.6 as MEDIUM and reports the percentage', async () => {
        const issue = await sim(...pair(8, 6));
        expect(issue).toMatchObject({ severity: 'MEDIUM' });
        expect(issue?.message).toContain('60%');
        expect(issue?.message).toContain('"theirs"');
      });

      it('flags exactly at 0.8 as HIGH', async () => {
        expect(await sim(...pair(9, 8))).toMatchObject({ severity: 'HIGH' });
      });

      it('reports the closest match when several titles are similar', async () => {
        const [mine, close] = pair(9, 8);
        const [, loose] = pair(8, 6);
        const issue = (await ai.evaluateQuality(mine, [{ ...loose, id: 'loose', title: 'Loose' }, close])).issues.find((i) => i.dimension === 'SIMILARITY');
        expect(issue?.message).toContain('"theirs"');
      });

      it('the fix is a title-specific rewrite that clears the flag', async () => {
        const [mine, twin] = pair(9, 9);
        const r = await ai.evaluateQuality(mine, [twin]);
        const issue = r.issues.find((i) => i.dimension === 'SIMILARITY');
        const fix = r.recommendedFixes.find((f) => f.issueId === issue?.id);
        expect(typeof fix?.suggestedValue).toBe('string');
        const after = await ai.evaluateQuality({ ...mine, longSynopsis: fix?.suggestedValue as string }, [twin]);
        expect(after.issues.some((i) => i.dimension === 'SIMILARITY')).toBe(false);
      });
    });

    describe('applying recommended fixes', () => {
      const apply = (item: MediaItem, fix: { field: keyof MediaItem; suggestedValue?: string | string[] }): MediaItem =>
        fix.suggestedValue === undefined ? item : ({ ...item, [fix.field]: fix.suggestedValue } as MediaItem);

      it('clears the missing-field issues and raises the score', async () => {
        const broken = base({ shortSynopsis: '', genres: [], ageRating: '', tags: [], keywords: [], highlights: [] });
        const before = await ai.evaluateQuality(broken, []);
        const fixed = before.recommendedFixes.reduce(apply, broken);
        const after = await ai.evaluateQuality(fixed, []);
        expect(after.issues.filter((i) => i.dimension === 'COMPLETENESS')).toEqual([]);
        expect(after.score).toBeGreaterThan(before.score);
      });

      it('clears a rating mismatch', async () => {
        const item = base({ ageRating: 'G', genres: ['Horror'], shortSynopsis: 'A killer stalks the frontier town, leaving blood on every door.' });
        const before = await ai.evaluateQuality(item, []);
        const fix = before.recommendedFixes.find((f) => f.field === 'ageRating');
        expect(fix?.suggestedValue).toBe('R');
        expect(fields(await ai.evaluateQuality(apply(item, fix as never), []))).not.toContain('ageRating');
      });

      it('clears a genre mismatch', async () => {
        const item = base({ genres: ['Comedy'] });
        const before = await ai.evaluateQuality(item, []);
        const fix = before.recommendedFixes.find((f) => f.field === 'genres');
        expect(fix?.suggestedValue).toEqual(['Western']);
        expect(fields(await ai.evaluateQuality(apply(item, fix as never), []))).not.toContain('genres');
      });

      it('clears a spoiler', async () => {
        const item = base({ longSynopsis: 'A weary sheriff defends the frontier town from outlaws. The mayor is revealed to be the killer. A storm gathers over the dusty desert road.' });
        const before = await ai.evaluateQuality(item, []);
        const fixed = before.recommendedFixes.reduce(apply, item);
        expect((await ai.evaluateQuality(fixed, [])).issues.some((i) => i.dimension === 'SPOILER')).toBe(false);
      });

      it('clears a repeated sentence', async () => {
        const item = base({ longSynopsis: 'The sheriff stands alone against the gang of outlaws. The sheriff stands alone against the gang of outlaws. A storm closes in over the frontier town.' });
        const fixed = (await ai.evaluateQuality(item, [])).recommendedFixes.reduce(apply, item);
        expect((await ai.evaluateQuality(fixed, [])).issues.some((i) => i.message.includes('repeated'))).toBe(false);
      });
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
