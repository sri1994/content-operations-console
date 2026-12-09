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

  describe('artwork', () => {
    const withArt = (id: string): MediaItem => ({ ...media(id), posterUrl: `/p-${id}.jpg`, backdropUrl: `/b-${id}.jpg` });
    const imgs = (sel: string) => Array.from(el().querySelectorAll<HTMLImageElement>(sel));
    const grid = { ...SECTIONS[2], mediaIds: ['a', 'b'] } as HomeSection;

    it('renders cover images for hero, rail, grid and promo when URLs are present', () => {
      render([...SECTIONS.slice(0, 2), grid, SECTIONS[3]], 'WEB_DESKTOP', [withArt('a'), withArt('b')]);
      expect(imgs('.hero img.art')[0].getAttribute('src')).toBe('/b-a.jpg');
      expect(imgs('.rail img.art').map((i) => i.getAttribute('src'))).toEqual(['/p-a.jpg', '/p-b.jpg']);
      expect(imgs('.grid-section img.art')).toHaveLength(2);
      expect(imgs('.promo img.art')[0].getAttribute('src')).toBe('/p.jpg');
    });

    it('shows token-styled fallback tiles when artwork is absent', () => {
      const noArt = (id: string) => ({ ...media(id), posterUrl: '', backdropUrl: '' });
      const promo = { ...SECTIONS[3], config: { imageUrl: '', ctaLabel: 'Go', ctaUrl: '' } } as HomeSection;
      render([SECTIONS[0], SECTIONS[1], promo], 'SMART_TV', [noArt('a'), noArt('b')]);
      expect(el().querySelectorAll('img')).toHaveLength(0);
      expect(el().querySelectorAll('.rail .initial')).toHaveLength(2);
      expect(el().querySelector('.hero h2')?.textContent).toBe('Title a');
      expect(el().querySelector('.promo .cta')?.textContent).toBe('Go');
    });

    it('swaps to the fallback when an image fails to load', () => {
      render([SECTIONS[1]], 'MOBILE_APP', [withArt('a'), withArt('b')]);
      const first = imgs('.rail img.art')[0];
      first.dispatchEvent(new Event('error'));
      fixture.detectChanges();
      expect(imgs('.rail img.art').map((i) => i.getAttribute('src'))).toEqual(['/p-b.jpg']);
      expect(el().querySelectorAll('.rail .initial')).toHaveLength(1);
    });

    it('falls back for a broken hero backdrop and promo image', () => {
      render([SECTIONS[0], SECTIONS[3]], 'SMART_TV', [withArt('a')]);
      for (const img of imgs('img.backdrop')) img.dispatchEvent(new Event('error'));
      fixture.detectChanges();
      expect(imgs('img.backdrop')).toHaveLength(0);
      expect(el().querySelector('.hero .cta')).not.toBeNull();
    });
  });

  it('caps grid columns at 2 on mobile', () => {
    const grid = [{ ...SECTIONS[2], mediaIds: ['a'] } as HomeSection];
    render(grid, 'WEB_DESKTOP');
    expect((el().querySelector('.grid') as HTMLElement).style.gridTemplateColumns).toContain('repeat(4');
    render(grid, 'MOBILE_APP');
    expect((el().querySelector('.grid') as HTMLElement).style.gridTemplateColumns).toContain('repeat(2');
  });
});
