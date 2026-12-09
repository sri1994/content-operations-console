import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AiConfigStore, CatalogueRepositoryService, CurrentUserStore } from '@ops/shared/data-access';
import { Dashboard } from './dashboard';

describe('Dashboard', () => {
  async function setup() {
    localStorage.clear();
    sessionStorage.clear();
    await TestBed.configureTestingModule({ imports: [Dashboard], providers: [provideRouter([])] }).compileComponents();
    TestBed.inject(CurrentUserStore).setRole('ADMIN');
    const fixture = TestBed.createComponent(Dashboard);
    await fixture.whenStable();
    const el = fixture.nativeElement as HTMLElement;
    const tile = (label: string): string => {
      const t = Array.from(el.querySelectorAll('ops-kpi-tile')).find((x) => x.querySelector('.label')?.textContent === label);
      return t?.querySelector('.value')?.textContent ?? '';
    };
    return { fixture, el, tile, repo: TestBed.inject(CatalogueRepositoryService), ai: TestBed.inject(AiConfigStore) };
  }

  it('shows KPIs that match the seeded catalogue', async () => {
    const { tile, repo } = await setup();
    const items = repo.mediaItems();
    const count = (s: string) => items.filter((m) => m.workflowState === s).length;
    expect(tile('Total Titles')).toBe(String(items.length));
    expect(tile('Draft')).toBe(String(count('DRAFT')));
    expect(tile('In Review')).toBe(String(count('IN_REVIEW')));
    expect(tile('Published')).toBe(String(count('PUBLISHED')));
    expect(tile('Avg Readiness')).toMatch(/^\d+%$/);
    expect(tile('Active Home Rails')).toBe('1');
    expect(tile('AI Provider')).toBe('Smart Mock');
  });

  it('updates live when the catalogue changes', async () => {
    const { fixture, tile, repo } = await setup();
    const before = repo.mediaItems().length;
    repo.remove(repo.mediaItems().find((m) => m.workflowState === 'DRAFT')?.id ?? '');
    await fixture.whenStable();
    expect(tile('Total Titles')).toBe(String(before - 1));
  });

  it('shows a dash for the average when the catalogue is empty', async () => {
    const { fixture, tile, repo } = await setup();
    for (const m of [...repo.mediaItems()]) repo.remove(m.id);
    await fixture.whenStable();
    expect(tile('Total Titles')).toBe('0');
    expect(tile('Avg Readiness')).toBe('—');
  });

  it('reports Live BYOK only when a key is set', async () => {
    const { fixture, tile, ai } = await setup();
    ai.setMode('byok');
    await fixture.whenStable();
    expect(tile('AI Provider')).toBe('Smart Mock');
    ai.save({ provider: 'anthropic', apiKey: 'test-key-value-0000' });
    await fixture.whenStable();
    expect(tile('AI Provider')).toBe('Live BYOK');
    ai.clearKey();
    await fixture.whenStable();
    expect(tile('AI Provider')).toBe('Smart Mock');
  });

  it('links to the other features', async () => {
    const { el } = await setup();
    expect(Array.from(el.querySelectorAll('.jump a')).map((a) => a.getAttribute('href'))).toEqual([
      '/catalogue',
      '/workflow',
      '/ai-studio',
      '/home-builder',
    ]);
  });
});
