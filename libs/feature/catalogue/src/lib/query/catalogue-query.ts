import { CatalogueFilterState } from '@ops/shared/ui';
import { MEDIA_TYPES, MediaItem, WORKFLOW_STATES } from '@ops/shared/domain';

export interface FacetOptions {
  mediaTypes: readonly MediaItem['type'][];
  states: readonly MediaItem['workflowState'][];
  genres: readonly string[];
  ageRatings: readonly string[];
}

/** Case-insensitive substring match on title, tags and keywords. A blank query matches everything. */
export function matchesSearch(item: MediaItem, query: string): boolean {
  const q = query.trim().toLowerCase();
  if (q === '') return true;
  return [item.title, ...item.tags, ...item.keywords].some((s) => s.toLowerCase().includes(q));
}

/** AND across facets, OR within a facet; an empty facet is ignored. */
export function matchesFilters(item: MediaItem, f: CatalogueFilterState): boolean {
  if (f.types.length > 0 && !f.types.includes(item.type)) return false;
  if (f.states.length > 0 && !f.states.includes(item.workflowState)) return false;
  if (f.ageRatings.length > 0 && !f.ageRatings.includes(item.ageRating)) return false;
  if (f.genres.length > 0 && !item.genres.some((g) => f.genres.includes(g))) return false;
  return item.readinessScore >= f.readinessMin && item.readinessScore <= f.readinessMax;
}

export function filterCatalogue(
  items: readonly MediaItem[],
  query: string,
  filters: CatalogueFilterState,
): MediaItem[] {
  return items.filter((i) => matchesSearch(i, query) && matchesFilters(i, filters));
}

/** Genre and rating options come from the data so the UI never offers an empty facet. */
export function facetOptions(items: readonly MediaItem[]): FacetOptions {
  const sorted = (values: Iterable<string>): string[] =>
    [...new Set(values)].filter((v) => v !== '').sort((a, b) => a.localeCompare(b));
  return {
    mediaTypes: MEDIA_TYPES,
    states: WORKFLOW_STATES,
    genres: sorted(items.flatMap((i) => i.genres)),
    ageRatings: sorted(items.map((i) => i.ageRating)),
  };
}
