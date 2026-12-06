import { signal, computed } from '@angular/core';
import { MediaItem } from '@ops/shared/domain';
import { EMPTY_CATALOGUE_FILTERS } from '@ops/shared/ui';
import { facetOptions, filterCatalogue, matchesSearch } from './catalogue-query';

function item(over: Partial<MediaItem>): MediaItem {
  return {
    id: 'x',
    type: 'MOVIE',
    title: 'Untitled',
    shortSynopsis: '',
    longSynopsis: '',
    genres: [],
    subgenres: [],
    tags: [],
    keywords: [],
    highlights: [],
    ageRating: 'PG',
    releaseYear: 2020,
    durationMinutes: 90,
    posterUrl: '',
    backdropUrl: '',
    workflowState: 'DRAFT',
    readinessScore: 50,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

const ITEMS: MediaItem[] = [
  item({ id: '1', title: 'Night Harbor', genres: ['Thriller'], tags: ['noir'], keywords: ['port'], ageRating: 'R', readinessScore: 90, workflowState: 'PUBLISHED' }),
  item({ id: '2', title: 'Sunny Days', type: 'SERIES', genres: ['Comedy', 'Family'], tags: ['feel-good'], ageRating: 'G', readinessScore: 30 }),
  item({ id: '3', title: 'Quiet Fields', genres: ['Drama'], keywords: ['rural', 'Harbor'], ageRating: 'PG-13', workflowState: 'IN_REVIEW', readinessScore: 60 }),
];
const ids = (list: MediaItem[]): string[] => list.map((i) => i.id);

describe('matchesSearch', () => {
  it('matches title, tags and keywords case-insensitively', () => {
    expect(matchesSearch(ITEMS[0], 'NIGHT')).toBe(true);
    expect(matchesSearch(ITEMS[0], 'Noir')).toBe(true);
    expect(matchesSearch(ITEMS[0], 'por')).toBe(true);
    expect(matchesSearch(ITEMS[0], 'comedy')).toBe(false); // genre is not searched
  });

  it('treats blank and whitespace queries as match-all', () => {
    expect(matchesSearch(ITEMS[0], '')).toBe(true);
    expect(matchesSearch(ITEMS[0], '   ')).toBe(true);
  });
});

describe('filterCatalogue', () => {
  it('combines search across title and keywords', () => {
    expect(ids(filterCatalogue(ITEMS, 'harbor', EMPTY_CATALOGUE_FILTERS))).toEqual(['1', '3']);
  });

  it('ORs within a facet and ANDs across facets', () => {
    expect(ids(filterCatalogue(ITEMS, '', { ...EMPTY_CATALOGUE_FILTERS, genres: ['Drama', 'Comedy'] }))).toEqual(['2', '3']);
    expect(ids(filterCatalogue(ITEMS, '', { ...EMPTY_CATALOGUE_FILTERS, genres: ['Drama', 'Comedy'], types: ['SERIES'] }))).toEqual(['2']);
  });

  it.each([
    [{ states: ['PUBLISHED' as const] }, ['1']],
    [{ ageRatings: ['G', 'R'] }, ['1', '2']],
    [{ types: ['MOVIE' as const] }, ['1', '3']],
  ])('filters by single facet %j', (patch, expected) => {
    expect(ids(filterCatalogue(ITEMS, '', { ...EMPTY_CATALOGUE_FILTERS, ...patch }))).toEqual(expected);
  });

  it('treats the readiness range as inclusive at both bounds', () => {
    const r = (readinessMin: number, readinessMax: number): string[] =>
      ids(filterCatalogue(ITEMS, '', { ...EMPTY_CATALOGUE_FILTERS, readinessMin, readinessMax }));
    expect(r(30, 60)).toEqual(['2', '3']);
    expect(r(90, 100)).toEqual(['1']);
    expect(r(0, 29)).toEqual([]);
    expect(r(100, 100)).toEqual([]);
  });

  it('returns nothing for an empty catalogue or an unmatched query', () => {
    expect(filterCatalogue([], 'x', EMPTY_CATALOGUE_FILTERS)).toEqual([]);
    expect(filterCatalogue(ITEMS, 'zzz', EMPTY_CATALOGUE_FILTERS)).toEqual([]);
  });

  it('recomputes when query, filters or source signals change', () => {
    const source = signal<readonly MediaItem[]>(ITEMS);
    const query = signal('');
    const filters = signal(EMPTY_CATALOGUE_FILTERS);
    const result = computed(() => ids(filterCatalogue(source(), query(), filters())));
    expect(result()).toEqual(['1', '2', '3']);
    query.set('sunny');
    expect(result()).toEqual(['2']);
    query.set('');
    filters.set({ ...EMPTY_CATALOGUE_FILTERS, states: ['IN_REVIEW'] });
    expect(result()).toEqual(['3']);
    source.set([...ITEMS, item({ id: '4', workflowState: 'IN_REVIEW' })]);
    expect(result()).toEqual(['3', '4']);
  });
});

describe('facetOptions', () => {
  it('returns sorted, de-duplicated genres and ratings', () => {
    const o = facetOptions(ITEMS);
    expect(o.genres).toEqual(['Comedy', 'Drama', 'Family', 'Thriller']);
    expect(o.ageRatings).toEqual(['G', 'PG-13', 'R']);
  });

  it('handles an empty catalogue', () => {
    expect(facetOptions([])).toMatchObject({ genres: [], ageRatings: [] });
  });
});
