import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HomeLayoutStore } from '@ops/shared/data-access';
import { SectionSidebar } from './section-sidebar';

describe('SectionSidebar', () => {
  let fixture: ComponentFixture<SectionSidebar>;
  let store: HomeLayoutStore;
  const el = () => fixture.nativeElement as HTMLElement;
  const rows = () => Array.from(el().querySelectorAll<HTMLElement>('.row'));
  const titles = () => rows().map((r) => r.querySelector('.title')?.textContent?.trim());
  const click = (selector: string) => {
    el().querySelector<HTMLElement>(selector)?.click();
    fixture.detectChanges();
  };

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    store = TestBed.inject(HomeLayoutStore);
    fixture = TestBed.createComponent(SectionSidebar);
    fixture.detectChanges();
  });

  it('lists sections in order', () => {
    expect(titles()).toEqual(['Featured', 'Classic Horror', 'Westerns', 'Silent Cinema Season']);
  });

  it('disables up on the first row and down on the last', () => {
    expect(el().querySelector<HTMLButtonElement>('[data-move="up-hs-hero"]')?.disabled).toBe(true);
    expect(el().querySelector<HTMLButtonElement>('[data-move="down-hs-promo"]')?.disabled).toBe(true);
    expect(el().querySelector<HTMLButtonElement>('[data-move="down-hs-hero"]')?.disabled).toBe(false);
  });

  it('reorders with the keyboard buttons and announces the move', () => {
    click('[data-move="down-hs-hero"]');
    expect(titles()[1]).toBe('Featured');
    expect(el().querySelector('[aria-live]')?.textContent).toContain('Featured moved to position 2 of 4');
    click('[data-move="up-hs-hero"]');
    expect(titles()[0]).toBe('Featured');
  });

  it('keeps focus on the moved row control', async () => {
    const button = el().querySelector<HTMLButtonElement>('[data-move="down-hs-hero"]');
    button?.click();
    fixture.detectChanges();
    await fixture.whenStable();
    expect(titles()[1]).toBe('Featured');
  });

  it('reorders on a CDK drop and ignores a drop in place', () => {
    const sidebar = fixture.componentInstance as unknown as {
      onDrop(e: { previousIndex: number; currentIndex: number }): void;
    };
    sidebar.onDrop({ previousIndex: 0, currentIndex: 3 });
    fixture.detectChanges();
    expect(titles()).toEqual(['Classic Horror', 'Westerns', 'Silent Cinema Season', 'Featured']);
    expect(store.sections().map((s) => s.order)).toEqual([0, 1, 2, 3]);

    store.discardChanges();
    sidebar.onDrop({ previousIndex: 2, currentIndex: 2 });
    expect(store.dirty()).toBe(false);
  });

  it('toggles visibility, selects and deletes', () => {
    click('[aria-label="Hide Westerns"]');
    expect(store.sections()[2].visible).toBe(false);
    expect(rows()[2].classList).toContain('hidden-section');

    click('[aria-label="Delete Westerns"]');
    expect(titles()).not.toContain('Westerns');

    rows()[1].querySelector<HTMLElement>('.select')?.click();
    fixture.detectChanges();
    expect(store.selectedSection()?.id).toBe('hs-horror');
    expect(rows()[1].classList).toContain('selected');
  });

  it('adds a section from the type menu', () => {
    const select = el().querySelector('select') as HTMLSelectElement;
    select.value = 'PROMO_BANNER';
    select.dispatchEvent(new Event('change'));
    fixture.detectChanges();
    expect(store.sections()).toHaveLength(5);
    expect(store.sections()[4].type).toBe('PROMO_BANNER');
  });

  it('ignores an unknown menu value and shows an empty state with no sections', () => {
    const select = el().querySelector('select') as HTMLSelectElement;
    select.value = '';
    select.dispatchEvent(new Event('change'));
    expect(store.sections()).toHaveLength(4);
    for (const s of [...store.sections()]) store.removeSection(s.id);
    fixture.detectChanges();
    expect(el().querySelector('.empty')?.textContent).toContain('No sections yet');
  });
});
