import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MediaItem } from '@ops/shared/domain';
import { UiPosterGridComponent } from './poster-grid';

function item(over: Partial<MediaItem> = {}): MediaItem {
  return {
    id: 'm1',
    type: 'MOVIE',
    title: 'Alpha',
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
    posterUrl: 'https://example.test/p.jpg',
    backdropUrl: '',
    workflowState: 'DRAFT',
    readinessScore: 70,
    updatedAt: '2026-01-01T00:00:00.000Z',
    ...over,
  };
}

describe('UiPosterGridComponent', () => {
  let fixture: ComponentFixture<UiPosterGridComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  function render(items: MediaItem[]): void {
    fixture.componentRef.setInput('items', items);
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiPosterGridComponent);
  });

  it('renders one card per item with poster and badges', () => {
    render([item(), item({ id: 'm2', title: 'Beta' })]);
    expect(root().querySelectorAll('.card').length).toBe(2);
    expect(root().querySelector('img')?.getAttribute('alt')).toBe('Alpha poster');
    expect(root().querySelectorAll('ops-badge').length).toBe(4);
  });

  it('falls back to an initial when there is no poster', () => {
    render([item({ posterUrl: '' })]);
    expect(root().querySelector('img')).toBeNull();
    expect(root().querySelector('.placeholder')?.textContent?.trim()).toBe('A');
  });

  it('shows the empty slot for no items', () => {
    render([]);
    expect(root().querySelector('.grid')).toBeNull();
    expect(root().querySelector('[role=status]')?.textContent).toContain('No titles');
  });

  it('emits the clicked item', () => {
    const clicked: MediaItem[] = [];
    fixture.componentInstance.itemClick.subscribe((i) => clicked.push(i));
    render([item({ id: 'x' })]);
    root().querySelector<HTMLButtonElement>('.card')?.click();
    expect(clicked.map((i) => i.id)).toEqual(['x']);
  });
});
