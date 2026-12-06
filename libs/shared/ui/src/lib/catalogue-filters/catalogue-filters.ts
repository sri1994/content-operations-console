import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { MediaType, WORKFLOW_STATE_LABELS, WorkflowState } from '@ops/shared/domain';

export interface CatalogueFilterState {
  types: readonly MediaType[];
  states: readonly WorkflowState[];
  genres: readonly string[];
  ageRatings: readonly string[];
  readinessMin: number;
  readinessMax: number;
}

export const EMPTY_CATALOGUE_FILTERS: CatalogueFilterState = {
  types: [],
  states: [],
  genres: [],
  ageRatings: [],
  readinessMin: 0,
  readinessMax: 100,
};

type ListFacet = 'types' | 'states' | 'genres' | 'ageRatings';
interface Facet {
  key: ListFacet;
  label: string;
  options: readonly { id: string; text: string }[];
}

export function isFilterActive(f: CatalogueFilterState): boolean {
  return (
    f.types.length + f.states.length + f.genres.length + f.ageRatings.length > 0 ||
    f.readinessMin > 0 ||
    f.readinessMax < 100
  );
}

function clampScore(raw: string, fallback: number): number {
  const n = Number(raw);
  if (raw.trim() === '' || !Number.isFinite(n)) return fallback;
  return Math.min(100, Math.max(0, Math.round(n)));
}

/** Presentational multi-facet filter bar. The parent owns the state. */
@Component({
  selector: 'ops-catalogue-filters',
  templateUrl: './catalogue-filters.html',
  styleUrl: './catalogue-filters.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiCatalogueFiltersComponent {
  readonly value = input.required<CatalogueFilterState>();
  readonly mediaTypes = input<readonly MediaType[]>([]);
  readonly states = input<readonly WorkflowState[]>([]);
  readonly genres = input<readonly string[]>([]);
  readonly ageRatings = input<readonly string[]>([]);

  readonly valueChange = output<CatalogueFilterState>();

  protected readonly facets = computed<readonly Facet[]>(() => [
    { key: 'types', label: 'Media type', options: this.mediaTypes().map((o) => ({ id: o, text: o === 'MOVIE' ? 'Movie' : 'Series' })) },
    { key: 'states', label: 'Workflow state', options: this.states().map((o) => ({ id: o, text: WORKFLOW_STATE_LABELS[o] })) },
    { key: 'genres', label: 'Genre', options: this.genres().map((o) => ({ id: o, text: o })) },
    { key: 'ageRatings', label: 'Age rating', options: this.ageRatings().map((o) => ({ id: o, text: o })) },
  ]);
  protected readonly active = computed(() => isFilterActive(this.value()));

  protected isOn(facet: ListFacet, option: string): boolean {
    return (this.value()[facet] as readonly string[]).includes(option);
  }

  protected toggle(facet: ListFacet, option: string): void {
    const current = this.value()[facet] as readonly string[];
    const next = current.includes(option) ? current.filter((o) => o !== option) : [...current, option];
    this.valueChange.emit({ ...this.value(), [facet]: next });
  }

  /** Min and max are kept ordered: moving one past the other pulls the other along. */
  protected setRange(bound: 'min' | 'max', event: Event): void {
    const raw = event.target instanceof HTMLInputElement ? event.target.value : '';
    const v = this.value();
    if (bound === 'min') {
      const min = clampScore(raw, 0);
      this.valueChange.emit({ ...v, readinessMin: min, readinessMax: Math.max(min, v.readinessMax) });
    } else {
      const max = clampScore(raw, 100);
      this.valueChange.emit({ ...v, readinessMax: max, readinessMin: Math.min(max, v.readinessMin) });
    }
  }

  protected clear(): void {
    this.valueChange.emit(EMPTY_CATALOGUE_FILTERS);
  }
}
