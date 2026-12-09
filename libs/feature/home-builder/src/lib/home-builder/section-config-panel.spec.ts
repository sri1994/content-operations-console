import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CatalogueRepositoryService, HomeLayoutStore } from '@ops/shared/data-access';
import { SectionConfigPanel } from './section-config-panel';

describe('SectionConfigPanel', () => {
  let fixture: ComponentFixture<SectionConfigPanel>;
  let store: HomeLayoutStore;
  const el = () => fixture.nativeElement as HTMLElement;
  const input = (selector: string, value: string, type = 'input') => {
    const node = el().querySelector(selector) as HTMLInputElement;
    node.value = value;
    node.dispatchEvent(new Event(type));
    fixture.detectChanges();
  };
  const select = (id: string) => {
    store.select(id);
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    store = TestBed.inject(HomeLayoutStore);
    fixture = TestBed.createComponent(SectionConfigPanel);
    fixture.detectChanges();
  });

  it('prompts to select a section when nothing is selected', () => {
    expect(el().textContent).toContain('Select a section');
  });

  it('edits the rail title and card size', () => {
    select('hs-horror');
    input('input[type=text]', 'Creature Features');
    expect(store.sections()[1].title).toBe('Creature Features');
    input('select', 'LARGE', 'change');
    expect(store.sections()[1].config).toMatchObject({ cardSize: 'LARGE' });
    input('select', 'bogus', 'change');
    expect(store.sections()[1].config).toMatchObject({ cardSize: 'LARGE' });
  });

  it('edits the hero CTA text', () => {
    select('hs-hero');
    input('input[type=text]:nth-of-type(1)', 'x'); // title field first
    const fields = el().querySelectorAll<HTMLInputElement>('input[type=text]');
    fields[1].value = 'Start watching';
    fields[1].dispatchEvent(new Event('input'));
    expect(store.sections()[0].config).toMatchObject({ ctaLabel: 'Start watching' });
  });

  it('edits promo banner fields', () => {
    select('hs-promo');
    const fields = el().querySelectorAll<HTMLInputElement>('input[type=text]');
    expect(fields).toHaveLength(4);
    fields[1].value = '/new.jpg';
    fields[1].dispatchEvent(new Event('input'));
    fields[3].value = '/go';
    fields[3].dispatchEvent(new Event('input'));
    expect(store.sections()[3].config).toMatchObject({ imageUrl: '/new.jpg', ctaUrl: '/go' });
  });

  it.each([
    ['0', 2],
    ['99', 8],
    ['5.4', 5],
  ])('clamps grid columns %s to %s', (raw, expected) => {
    select('hs-westerns');
    input('input[type=number]', raw, 'change');
    expect(store.sections()[2].config).toMatchObject({ columns: expected });
  });

  it('ignores a non-numeric column value', () => {
    select('hs-westerns');
    input('input[type=number]', 'abc', 'change');
    expect(store.sections()[2].config).toMatchObject({ columns: 4 });
  });

  it('assigns, filters and removes content, showing state badges', () => {
    select('hs-westerns');
    const repo = TestBed.inject(CatalogueRepositoryService);
    const draft = repo.mediaItems().find((m) => m.workflowState === 'DRAFT');
    if (!draft) throw new Error('seed has no draft');

    input('input[type=search]', draft.title.toLowerCase());
    const picker = el().querySelector('.picker') as HTMLElement;
    expect(picker.textContent).toContain(draft.title);
    expect(picker.querySelector('ops-badge')?.textContent).toContain('Draft');

    (picker.querySelector('button') as HTMLButtonElement).click();
    fixture.detectChanges();
    expect(store.sections()[2].mediaIds).toContain(draft.id);
    expect(el().querySelector('.picker')?.textContent).toContain('No matching titles');

    el().querySelector<HTMLButtonElement>(`[aria-label="Remove ${draft.title}"]`)?.click();
    fixture.detectChanges();
    expect(store.sections()[2].mediaIds).not.toContain(draft.id);
  });

  it('shows an empty state for a section without content', () => {
    select('hs-promo');
    store.unassignMedia('hs-promo', 'm-004');
    fixture.detectChanges();
    expect(el().querySelector('[aria-label="Assigned content"]')?.textContent).toContain('Nothing assigned yet');
  });
});
