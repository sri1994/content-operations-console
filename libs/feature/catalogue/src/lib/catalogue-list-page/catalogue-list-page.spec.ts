import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ActivatedRoute, Router, provideRouter } from '@angular/router';
import { CatalogueRepositoryService, CurrentUserStore, ToastStore } from '@ops/shared/data-access';
import { EMPTY_CATALOGUE_FILTERS } from '@ops/shared/ui';
import { UserRole } from '@ops/shared/domain';
import { CatalogueListPage } from './catalogue-list-page';

describe('CatalogueListPage', () => {
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };

  let fixture: ComponentFixture<CatalogueListPage>;
  let page: CatalogueListPage;
  let repo: CatalogueRepositoryService;
  let user: CurrentUserStore;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const rows = (): number => root().querySelectorAll('ops-data-table tbody tr').length;

  async function render(role: UserRole = 'ADMIN'): Promise<void> {
    user.setRole(role);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function type(text: string): void {
    const input = root().querySelector<HTMLInputElement>('.search');
    if (!input) throw new Error('no search');
    input.value = text;
    input.dispatchEvent(new Event('input'));
    fixture.detectChanges();
  }

  beforeEach(() => {
    localStorage.clear();
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    TestBed.configureTestingModule({ providers: [provideRouter([])] });
    fixture = TestBed.createComponent(CatalogueListPage);
    page = fixture.componentInstance;
    repo = TestBed.inject(CatalogueRepositoryService);
    user = TestBed.inject(CurrentUserStore);
  });

  afterEach(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  it('lists every title with an unfiltered count', async () => {
    await render();
    const total = repo.mediaItems().length;
    expect(rows()).toBe(total);
    expect(root().textContent).toContain(`${total} of ${total} titles`);
  });

  describe('computed signals', () => {
    it('filtered follows query instantly', async () => {
      await render();
      const first = repo.mediaItems()[0];
      page.query.set(first.title.toUpperCase());
      expect(page.filtered().some((m) => m.id === first.id)).toBe(true);
      expect(page.filtered().length).toBeLessThanOrEqual(repo.mediaItems().length);
      page.query.set('zzz-no-such-title');
      expect(page.filtered()).toEqual([]);
      page.query.set('');
      expect(page.filtered().length).toBe(repo.mediaItems().length);
    });

    it('filtered follows facet filters', async () => {
      await render();
      page.filters.set({ ...EMPTY_CATALOGUE_FILTERS, types: ['SERIES'] });
      expect(page.filtered().length).toBeGreaterThan(0);
      expect(page.filtered().every((m) => m.type === 'SERIES')).toBe(true);
      page.filters.set({ ...EMPTY_CATALOGUE_FILTERS, readinessMin: 101 });
      expect(page.filtered()).toEqual([]);
    });

    it('options are derived from the data', async () => {
      await render();
      const genres = page.options().genres;
      expect(genres.length).toBeGreaterThan(0);
      expect([...genres].sort((a, b) => a.localeCompare(b))).toEqual([...genres]);
    });

    it('updates when the repository changes', async () => {
      await render();
      const before = page.filtered().length;
      repo.remove(repo.mediaItems()[0].id);
      expect(page.filtered().length).toBe(before - 1);
    });
  });

  it('typing in the search box filters the table, and an empty result offers a reset', async () => {
    await render();
    type('zzz-no-such-title');
    expect(rows()).toBe(0);
    expect(root().textContent).toContain('No titles match');
    root().querySelector<HTMLButtonElement>('.link')?.click();
    fixture.detectChanges();
    expect(page.query()).toBe('');
    expect(rows()).toBe(repo.mediaItems().length);
  });

  it('toggles between table and poster grid', async () => {
    await render();
    const [, gridBtn] = Array.from(root().querySelectorAll<HTMLButtonElement>('.view button'));
    gridBtn.click();
    fixture.detectChanges();
    expect(page.view()).toBe('grid');
    expect(root().querySelector('ops-data-table')).toBeNull();
    expect(root().querySelectorAll('ops-poster-grid .card').length).toBe(repo.mediaItems().length);
    expect(gridBtn.getAttribute('aria-pressed')).toBe('true');
  });

  it('opens the editor in create mode and in edit mode on row click', async () => {
    await render();
    root().querySelector<HTMLButtonElement>('.btn.primary')?.click();
    fixture.detectChanges();
    expect(root().querySelector('ops-media-editor-drawer [role=dialog]')).not.toBeNull();
    expect(root().querySelector('h2')?.textContent).toContain('New title');
    root().querySelector<HTMLButtonElement>('ops-media-editor-drawer .close')?.click();
    fixture.detectChanges();
    expect(root().querySelector('ops-media-editor-drawer [role=dialog]')).toBeNull();
    root().querySelector<HTMLElement>('ops-data-table tbody tr')?.click();
    fixture.detectChanges();
    expect(page['editing']()).not.toBeNull();
  });

  it('opens the import modal', async () => {
    await render();
    root().querySelectorAll<HTMLButtonElement>('.bar .btn')[0].click();
    fixture.detectChanges();
    expect(root().querySelector('ops-import-modal dialog')?.hasAttribute('open')).toBe(true);
  });

  it('shows a notice after an import', async () => {
    await render();
    page['onImported'](3);
    fixture.detectChanges();
    expect(root().textContent).toContain('Imported 3 titles as drafts.');
    page['onImported'](1);
    expect(page['notice']()).toBe('Imported 1 title as drafts.');
  });

  describe('bulk delete (table only)', () => {
    it('confirms, then deletes the selected rows', async () => {
      await render('ADMIN');
      const [a, b] = repo.mediaItems();
      page.selectedKeys.set([a.id, b.id]);
      fixture.detectChanges();
      root().querySelector<HTMLButtonElement>('.btn.danger')?.click();
      fixture.detectChanges();
      expect(repo.getById(a.id)).toBeDefined();
      // The editor drawer has its own confirm dialog; the page-level one comes last.
      Array.from(root().querySelectorAll<HTMLButtonElement>('ops-confirm-dialog .confirm')).at(-1)?.click();
      fixture.detectChanges();
      expect(repo.getById(a.id)).toBeUndefined();
      expect(repo.getById(b.id)).toBeUndefined();
      expect(page.selectedKeys()).toEqual([]);
      expect(root().textContent).toContain('Deleted 2 titles.');
    });

    it('only counts selected rows that are still visible', async () => {
      await render('ADMIN');
      const [a, b] = repo.mediaItems();
      page.selectedKeys.set([a.id, b.id]);
      page.query.set(a.title);
      const visible = page.filtered().map((m) => m.id);
      expect(page['selectedVisible']().every((id) => visible.includes(id))).toBe(true);
      expect(page['selectedVisible']()).toContain(a.id);
    });

    it('reports titles the role may not delete and keeps them', async () => {
      await render('EDITOR');
      const published = repo.mediaItems().find((m) => m.workflowState === 'PUBLISHED');
      if (!published) throw new Error('seed has no published item');
      page.selectedKeys.set([published.id]);
      page['bulkDelete']();
      expect(repo.getById(published.id)).toBeDefined();
      expect(page['notice']()).toContain('1 could not be deleted');
    });

    it('is hidden in grid view', async () => {
      await render();
      page.selectedKeys.set([repo.mediaItems()[0].id]);
      page.view.set('grid');
      fixture.detectChanges();
      expect(root().querySelector('.btn.danger')).toBeNull();
    });
  });

  describe('cross-feature actions', () => {
    const rowFor = (id: string): HTMLElement => {
      const title = repo.getById(id)?.title ?? '';
      const row = Array.from(root().querySelectorAll<HTMLElement>('ops-data-table tbody tr')).find((r) =>
        (r.textContent ?? '').includes(title),
      );
      if (!row) throw new Error(`no row for ${id}`);
      return row;
    };
    const action = (id: string, label: string): HTMLButtonElement | undefined =>
      Array.from(rowFor(id).querySelectorAll<HTMLButtonElement>('.row-actions button')).find(
        (b) => b.textContent?.trim() === label,
      );

    it('Inspect Quality and AI Enhance navigate to the matching AI Studio drawer without opening the editor', async () => {
      const navigate = jest.spyOn(TestBed.inject(Router), 'navigate').mockResolvedValue(true);
      await render();
      action('m-001', 'Inspect Quality')?.click();
      action('m-001', 'AI Enhance')?.click();
      expect(navigate).toHaveBeenNthCalledWith(1, ['/ai-studio'], { queryParams: { item: 'm-001', drawer: 'quality' } });
      expect(navigate).toHaveBeenNthCalledWith(2, ['/ai-studio'], { queryParams: { item: 'm-001', drawer: 'enhance' } });
      expect(page['editing']()).toBeNull();
    });

    it('offers Feature on Home Screen only for published titles', async () => {
      await render();
      expect(action('m-001', 'Feature on Home Screen')).toBeDefined();
      expect(action('m-005', 'Feature on Home Screen')).toBeUndefined();
      expect(action('m-006', 'Feature on Home Screen')).toBeUndefined();
    });

    it('hides Feature on Home Screen from editors', async () => {
      await render('EDITOR');
      expect(action('m-007', 'Feature on Home Screen')).toBeUndefined();
      expect(action('m-007', 'Inspect Quality')).toBeDefined();
    });

    it('features a published title on the picked rail and reports it', async () => {
      await render('SENIOR_EDITOR');
      action('m-007', 'Feature on Home Screen')?.click();
      fixture.detectChanges();
      const options = Array.from(root().querySelectorAll<HTMLButtonElement>('ops-rail-picker li button'));
      expect(options.length).toBe(1);
      options[0].click();
      fixture.detectChanges();
      expect(repo.homeSections().find((s) => s.id === 'hs-horror')?.mediaIds).toContain('m-007');
      expect(root().querySelector('.notice')?.textContent).toContain('Featured');
      expect(root().querySelector('ops-rail-picker li')).toBeNull();
    });

    it('reports a duplicate and keeps the picker open', async () => {
      await render();
      action('m-001', 'Feature on Home Screen')?.click();
      fixture.detectChanges();
      root().querySelector<HTMLButtonElement>('ops-rail-picker li button')?.click();
      fixture.detectChanges();
      expect(root().querySelector('.notice')?.textContent).toContain('already on that rail');
      expect(root().querySelector('ops-rail-picker li')).not.toBeNull();
    });

    it('reports a denied role instead of silently failing', async () => {
      await render();
      action('m-007', 'Feature on Home Screen')?.click();
      user.setRole('EDITOR');
      fixture.detectChanges();
      page['featureOn']('hs-horror');
      expect(page['notice']()).toContain('may not');
    });
  });

  describe('?item deep link', () => {
    const go = async (queryParams: Record<string, string | null>): Promise<void> => {
      await TestBed.inject(Router).navigate([], { queryParams });
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const drawerTitle = (): string => root().querySelector('ops-media-editor-drawer h2')?.textContent ?? '';

    it('opens the editor for ?item=<id>', async () => {
      await render();
      await go({ item: 'm-001' });
      expect(drawerTitle()).toContain(repo.getById('m-001')?.title);
      expect(page['editing']()?.id).toBe('m-001');
    });

    it('reacts to the param changing to another title', async () => {
      await render();
      await go({ item: 'm-001' });
      await go({ item: 'm-002' });
      expect(page['editing']()?.id).toBe('m-002');
      expect(drawerTitle()).toContain(repo.getById('m-002')?.title);
    });

    it('clears the param when the editor closes, so the title can be reopened', async () => {
      await render();
      await go({ item: 'm-001' });
      root().querySelector<HTMLButtonElement>('ops-media-editor-drawer .close')?.click();
      fixture.detectChanges();
      await fixture.whenStable();
      expect(TestBed.inject(ActivatedRoute).snapshot.queryParamMap.has('item')).toBe(false);
      expect(root().querySelector('ops-media-editor-drawer [role=dialog]')).toBeNull();
      await go({ item: 'm-001' });
      expect(page['editing']()?.id).toBe('m-001');
      expect(root().querySelector('ops-media-editor-drawer [role=dialog]')).not.toBeNull();
    });

    it('warns and clears the param for an unknown title', async () => {
      await render();
      await go({ item: 'nope' });
      expect(root().querySelector('ops-media-editor-drawer [role=dialog]')).toBeNull();
      expect(TestBed.inject(ToastStore).toasts()).toHaveLength(1);
      expect(TestBed.inject(ActivatedRoute).snapshot.queryParamMap.has('item')).toBe(false);
    });

    it('does nothing without the param', async () => {
      await render();
      await go({ other: 'x' });
      expect(page['editing']()).toBeNull();
      expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
    });
  });
});
