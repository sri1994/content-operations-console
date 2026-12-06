import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MediaType, WorkflowState } from '@ops/shared/domain';
import {
  CatalogueFilterState,
  EMPTY_CATALOGUE_FILTERS,
  UiCatalogueFiltersComponent,
  isFilterActive,
} from './catalogue-filters';

describe('UiCatalogueFiltersComponent', () => {
  let fixture: ComponentFixture<UiCatalogueFiltersComponent>;
  let emitted: CatalogueFilterState[];
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function setup(value: CatalogueFilterState = EMPTY_CATALOGUE_FILTERS): void {
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('mediaTypes', ['MOVIE', 'SERIES'] satisfies MediaType[]);
    fixture.componentRef.setInput('states', ['DRAFT', 'PUBLISHED'] satisfies WorkflowState[]);
    fixture.componentRef.setInput('genres', ['Drama', 'Comedy']);
    fixture.componentRef.setInput('ageRatings', ['PG', 'R']);
    fixture.detectChanges();
  }

  function number(label: 'Min' | 'Max'): HTMLInputElement {
    const el = Array.from(root().querySelectorAll('.range label'))
      .find((l) => l.textContent?.trim().startsWith(label))
      ?.querySelector('input');
    if (!el) throw new Error(`no ${label} input`);
    return el;
  }

  function type(input: HTMLInputElement, text: string): void {
    input.value = text;
    input.dispatchEvent(new Event('change'));
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiCatalogueFiltersComponent);
    emitted = [];
    fixture.componentInstance.valueChange.subscribe((v) => emitted.push(v));
  });

  it('renders every facet with its options', () => {
    setup();
    expect(root().querySelectorAll('fieldset').length).toBe(5);
    expect(root().textContent).toContain('Draft');
    expect(root().querySelectorAll('.chip').length).toBe(8);
  });

  it('hides a facet with no options', () => {
    fixture.componentRef.setInput('value', EMPTY_CATALOGUE_FILTERS);
    fixture.detectChanges();
    expect(root().querySelectorAll('.chip').length).toBe(0);
  });

  it('toggles an option on and off', () => {
    setup();
    root().querySelector<HTMLInputElement>('.chip input')?.click();
    expect(emitted.at(-1)?.types).toEqual(['MOVIE']);
    setup({ ...EMPTY_CATALOGUE_FILTERS, types: ['MOVIE'] });
    root().querySelector<HTMLInputElement>('.chip input')?.click();
    expect(emitted.at(-1)?.types).toEqual([]);
  });

  it('clamps and orders the readiness range', () => {
    setup({ ...EMPTY_CATALOGUE_FILTERS, readinessMin: 20, readinessMax: 40 });
    type(number('Min'), '75');
    expect(emitted.at(-1)).toMatchObject({ readinessMin: 75, readinessMax: 75 });
    type(number('Max'), '500');
    expect(emitted.at(-1)?.readinessMax).toBe(100);
    type(number('Min'), 'abc');
    expect(emitted.at(-1)?.readinessMin).toBe(0);
    type(number('Min'), '-5');
    expect(emitted.at(-1)?.readinessMin).toBe(0);
  });

  it('disables Clear when nothing is active and resets when clicked', () => {
    setup();
    const clear = root().querySelector<HTMLButtonElement>('.clear');
    expect(clear?.disabled).toBe(true);
    setup({ ...EMPTY_CATALOGUE_FILTERS, genres: ['Drama'] });
    expect(clear?.disabled).toBe(false);
    clear?.click();
    expect(emitted.at(-1)).toEqual(EMPTY_CATALOGUE_FILTERS);
  });

  it('isFilterActive detects range and list filters', () => {
    expect(isFilterActive(EMPTY_CATALOGUE_FILTERS)).toBe(false);
    expect(isFilterActive({ ...EMPTY_CATALOGUE_FILTERS, readinessMax: 99 })).toBe(true);
    expect(isFilterActive({ ...EMPTY_CATALOGUE_FILTERS, ageRatings: ['R'] })).toBe(true);
  });
});
