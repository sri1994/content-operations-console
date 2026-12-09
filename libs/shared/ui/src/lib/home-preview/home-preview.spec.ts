import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HomeSection, MediaItem, PreviewDevice, WorkflowState } from '@ops/shared/domain';
import { UiHomePreviewComponent } from './home-preview';

function media(id: string, workflowState: WorkflowState = 'PUBLISHED'): MediaItem {
  return {
    id,
    title: `Title ${id}`,
    shortSynopsis: `About ${id}`,
    posterUrl: '',
    backdropUrl: '/b.jpg',
    workflowState,
  } as MediaItem;
}

const base = { order: 0, visible: true };
const SECTIONS: HomeSection[] = [
  { ...base, id: 'h', type: 'HERO_BANNER', title: 'Hero', mediaIds: ['a'], config: { autoplay: true, rotationSeconds: 8, ctaLabel: 'Play now' } },
  { ...base, id: 'r', type: 'CONTENT_RAIL', title: 'Rail', mediaIds: ['a', 'b', 'ghost'], config: { cardSize: 'LARGE', showProgress: false } },
  { ...base, id: 'g', type: 'GRID', title: 'Grid', mediaIds: [], config: { columns: 4 } },
  { ...base, id: 'p', type: 'PROMO_BANNER', title: 'Promo', mediaIds: [], config: { imageUrl: '/p.jpg', ctaLabel: 'Go', ctaUrl: '/x' } },
];

describe('UiHomePreviewComponent', () => {
  let fixture: ComponentFixture<UiHomePreviewComponent>;
  const el = () => fixture.nativeElement as HTMLElement;

  function render(sections: HomeSection[], device: PreviewDevice = 'SMART_TV', items = [media('a'), media('b', 'DRAFT')]) {
    fixture.componentRef.setInput('sections', sections);
    fixture.componentRef.setInput('media', items);
    fixture.componentRef.setInput('device', device);
    fixture.detectChanges();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiHomePreviewComponent);
  });

  it('renders every section type with its content and CTA text', () => {
    render(SECTIONS);
    expect(el().querySelector('.hero h2')?.textContent).toBe('Title a');
    expect(el().querySelector('.hero .cta')?.textContent).toBe('Play now');
    expect(el().querySelector('.rail h2')?.textContent).toBe('Rail');
    expect(el().querySelector('.grid-section h2')?.textContent).toBe('Grid');
    expect(el().querySelector('.promo .cta')?.textContent).toBe('Go');
  });

  it('skips media ids that no longer exist and flags non-published titles', () => {
    render(SECTIONS);
    const names = Array.from(el().querySelectorAll('.rail .name')).map((n) => n.textContent);
    expect(names).toEqual(['Title a', 'Title b']);
    expect(el().querySelectorAll('.rail .flag')).toHaveLength(1);
  });

  it('shows empty states', () => {
    render([]);
    expect(el().querySelector('[role=status]')?.textContent).toContain('No visible sections');
    render(SECTIONS);
    expect(el().querySelector('.grid-section .empty')?.textContent).toContain('No titles');
  });

  it('shows a hero placeholder when no title is assigned', () => {
    render([{ ...SECTIONS[0], mediaIds: [] } as HomeSection]);
    expect(el().querySelector('.hero .empty')?.textContent).toContain('no title assigned');
  });

  it.each([
    ['SMART_TV', true, false],
    ['WEB_DESKTOP', true, false],
    ['MOBILE_APP', false, true],
  ] as const)('%s chrome: top bar=%s, tab bar=%s', (device, top, tab) => {
    render(SECTIONS, device);
    expect(!!el().querySelector('.topbar')).toBe(top);
    expect(!!el().querySelector('.tabbar')).toBe(tab);
    expect(el().querySelector('.ott')?.getAttribute('data-device')).toBe(device);
  });

  it('caps grid columns at 2 on mobile', () => {
    const grid = [{ ...SECTIONS[2], mediaIds: ['a'] } as HomeSection];
    render(grid, 'WEB_DESKTOP');
    expect((el().querySelector('.grid') as HTMLElement).style.gridTemplateColumns).toContain('repeat(4');
    render(grid, 'MOBILE_APP');
    expect((el().querySelector('.grid') as HTMLElement).style.gridTemplateColumns).toContain('repeat(2');
  });
});
