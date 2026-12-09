import { TestBed } from '@angular/core/testing';
import { UserRole } from '@ops/shared/domain';
import { CatalogueRepositoryService, NotFoundError, PermissionDeniedError } from '../catalogue/catalogue-repository';
import { CurrentUserStore } from '../current-user.store';
import { HomeLayoutStore, RailAssignmentError, WarningsNotAcknowledgedError } from './home-layout.store';

function boot(role: UserRole): { store: HomeLayoutStore; repo: CatalogueRepositoryService } {
  localStorage.clear();
  TestBed.resetTestingModule();
  TestBed.inject(CurrentUserStore).setRole(role);
  return { store: TestBed.inject(HomeLayoutStore), repo: TestBed.inject(CatalogueRepositoryService) };
}

const ids = (store: HomeLayoutStore) => store.sections().map((s) => s.id);

describe('HomeLayoutStore', () => {
  it('starts from the saved layout, on the Smart TV device, and is not dirty', () => {
    const { store } = boot('ADMIN');
    expect(ids(store)).toEqual(['hs-hero', 'hs-horror', 'hs-westerns', 'hs-promo']);
    expect(store.device()).toBe('SMART_TV');
    expect(store.dirty()).toBe(false);
    expect(store.selectedSection()).toBeNull();
  });

  describe('reordering', () => {
    it('reorders and renumbers, marking the layout dirty', () => {
      const { store } = boot('ADMIN');
      store.reorder(0, 2);
      expect(ids(store)).toEqual(['hs-horror', 'hs-westerns', 'hs-hero', 'hs-promo']);
      expect(store.sections().map((s) => s.order)).toEqual([0, 1, 2, 3]);
      expect(store.dirty()).toBe(true);
    });

    it('moveUp / moveDown swap neighbours and ignore the boundaries', () => {
      const { store } = boot('ADMIN');
      store.moveUp('hs-hero');
      store.moveDown('hs-promo');
      store.moveUp('unknown');
      expect(ids(store)).toEqual(['hs-hero', 'hs-horror', 'hs-westerns', 'hs-promo']);
      store.moveDown('hs-hero');
      store.moveUp('hs-promo');
      expect(ids(store)).toEqual(['hs-horror', 'hs-hero', 'hs-promo', 'hs-westerns']);
    });

    it('ignores out-of-range reorders', () => {
      const { store } = boot('ADMIN');
      store.reorder(0, 9);
      expect(store.dirty()).toBe(false);
    });
  });

  describe('section management', () => {
    it('adds a typed section, appends it and selects it', () => {
      const { store } = boot('ADMIN');
      const added = store.addSection('GRID');
      expect(added.type).toBe('GRID');
      expect(store.sections()).toHaveLength(5);
      expect(added.order).toBe(4);
      expect(store.selectedSection()?.id).toBe(added.id);
    });

    it('toggles visibility, which drives visibleSections', () => {
      const { store } = boot('ADMIN');
      store.toggleVisibility('hs-promo');
      expect(store.visibleSections().map((s) => s.id)).not.toContain('hs-promo');
      store.toggleVisibility('hs-promo');
      expect(store.visibleSections()).toHaveLength(4);
    });

    it('deletes a section, renumbers and moves the selection to a neighbour', () => {
      const { store } = boot('ADMIN');
      store.select('hs-horror');
      store.removeSection('hs-horror');
      expect(ids(store)).toEqual(['hs-hero', 'hs-westerns', 'hs-promo']);
      expect(store.sections().map((s) => s.order)).toEqual([0, 1, 2]);
      expect(store.selectedSection()?.id).toBe('hs-westerns');
    });

    it('clears the selection when the last section is deleted and ignores unknown ids', () => {
      const { store } = boot('ADMIN');
      store.removeSection('nope');
      expect(store.sections()).toHaveLength(4);
      for (const id of ids(store)) {
        store.select(id);
        store.removeSection(id);
      }
      expect(store.sections()).toEqual([]);
      expect(store.selectedSection()).toBeNull();
    });

    it('sets the title and patches only config keys that belong to the type', () => {
      const { store } = boot('ADMIN');
      store.setTitle('hs-hero', 'Tonight');
      store.patchConfig('hs-hero', { ctaLabel: 'Watch', columns: 9 });
      const hero = store.sections()[0];
      expect(hero.title).toBe('Tonight');
      expect(hero.config).toEqual({ autoplay: true, rotationSeconds: 8, ctaLabel: 'Watch' });
    });

    it('assigns media once and unassigns it', () => {
      const { store } = boot('ADMIN');
      store.assignMedia('hs-westerns', 'm-001');
      store.assignMedia('hs-westerns', 'm-001');
      expect(store.sections()[2].mediaIds).toEqual(['m-016', 'm-018', 'm-001']);
      store.unassignMedia('hs-westerns', 'm-001');
      expect(store.sections()[2].mediaIds).toEqual(['m-016', 'm-018']);
    });

    it('discards changes back to the saved layout', () => {
      const { store } = boot('ADMIN');
      store.removeSection('hs-hero');
      store.discardChanges();
      expect(store.dirty()).toBe(false);
      expect(store.sections()).toHaveLength(4);
    });
  });

  describe('device switching', () => {
    it.each(['WEB_DESKTOP', 'MOBILE_APP', 'SMART_TV'] as const)('switches to %s', (device) => {
      const { store } = boot('ADMIN');
      store.setDevice(device);
      expect(store.device()).toBe(device);
    });
  });

  describe('publishing validation', () => {
    function withDraft(role: UserRole) {
      const ctx = boot(role);
      const draft = ctx.repo.mediaItems().find((m) => m.workflowState === 'DRAFT');
      if (!draft) throw new Error('seed has no draft item');
      ctx.store.assignMedia('hs-horror', draft.id);
      return { ...ctx, draft };
    }

    it('warns when a draft is placed in a visible section', () => {
      const { store, draft } = withDraft('ADMIN');
      expect(store.warnings().some((w) => w.mediaId === draft.id && w.sectionId === 'hs-horror')).toBe(true);
    });

    it('drops the warning when the section is hidden or the item removed', () => {
      const { store, draft } = withDraft('ADMIN');
      store.toggleVisibility('hs-horror');
      expect(store.warnings().some((w) => w.mediaId === draft.id)).toBe(false);
      store.toggleVisibility('hs-horror');
      store.unassignMedia('hs-horror', draft.id);
      expect(store.warnings().some((w) => w.mediaId === draft.id)).toBe(false);
    });

    it('requires acknowledgment before going live, and resets it when warnings change', () => {
      const { store, repo, draft } = withDraft('ADMIN');
      const baseline = store.warnings().length;
      expect(store.canSetLive()).toBe(baseline === 0);
      expect(() => store.setLive()).toThrow(WarningsNotAcknowledgedError);

      store.acknowledgeWarnings();
      expect(store.warningsAcknowledged()).toBe(true);
      expect(store.canSetLive()).toBe(true);

      store.assignMedia('hs-westerns', draft.id); // new warning invalidates the acknowledgment
      expect(store.warningsAcknowledged()).toBe(false);
      expect(store.canSetLive()).toBe(false);

      store.acknowledgeWarnings();
      store.setLive();
      expect(repo.homeSections().find((s) => s.id === 'hs-horror')?.mediaIds).toContain(draft.id);
      expect(store.dirty()).toBe(false);
    });

    it('can go live straight away when there are no warnings', () => {
      const { store, repo } = boot('SENIOR_EDITOR');
      const published = repo.mediaItems().filter((m) => m.workflowState === 'PUBLISHED');
      for (const s of store.sections()) for (const id of [...s.mediaIds]) {
        if (!published.some((p) => p.id === id)) store.unassignMedia(s.id, id);
      }
      expect(store.warnings()).toEqual([]);
      store.toggleVisibility('hs-promo');
      store.setLive();
      expect(repo.homeSections().find((s) => s.id === 'hs-promo')?.visible).toBe(false);
    });
  });

  describe('permissions', () => {
    it('denies EDITOR from setting the layout live', () => {
      const { store, repo } = boot('EDITOR');
      store.toggleVisibility('hs-promo');
      expect(store.canManage()).toBe(false);
      expect(store.canSetLive()).toBe(false);
      expect(() => store.setLive()).toThrow(PermissionDeniedError);
      expect(repo.homeSections().find((s) => s.id === 'hs-promo')?.visible).toBe(true);
    });

    it.each(['SENIOR_EDITOR', 'ADMIN'] as const)('allows %s to manage', (role) => {
      expect(boot(role).store.canManage()).toBe(true);
    });
  });

  describe('addTitleToRail', () => {
    const railMedia = (repo: CatalogueRepositoryService) =>
      repo.homeSections().find((s) => s.id === 'hs-horror')?.mediaIds;

    it('adds a published title to a rail and saves it', () => {
      const { store, repo } = boot('SENIOR_EDITOR');
      store.addTitleToRail('hs-horror', 'm-007');
      expect(railMedia(repo)).toContain('m-007');
      expect(store.sections().find((s) => s.id === 'hs-horror')?.mediaIds).toContain('m-007');
      expect(store.dirty()).toBe(false);
    });

    it('does not save unrelated unsaved edits', () => {
      const { store, repo } = boot('ADMIN');
      store.setTitle('hs-horror', 'Renamed');
      store.addTitleToRail('hs-horror', 'm-007');
      expect(repo.homeSections().find((s) => s.id === 'hs-horror')?.title).toBe('Classic Horror');
      expect(store.dirty()).toBe(true);
    });

    it('denies an editor and leaves the layout untouched', () => {
      const { store, repo } = boot('EDITOR');
      expect(() => store.addTitleToRail('hs-horror', 'm-007')).toThrow(PermissionDeniedError);
      expect(railMedia(repo)).not.toContain('m-007');
    });

    it('rejects draft and in-review titles', () => {
      const { store } = boot('ADMIN');
      expect(() => store.addTitleToRail('hs-horror', 'm-009')).toThrow(RailAssignmentError);
      expect(() => store.addTitleToRail('hs-horror', 'm-006')).toThrow(RailAssignmentError);
    });

    it('rejects duplicates and non-rail sections with a reason', () => {
      const { store } = boot('ADMIN');
      expect(() => store.addTitleToRail('hs-horror', 'm-001')).toThrow(expect.objectContaining({ reason: 'DUPLICATE' }));
      expect(() => store.addTitleToRail('hs-westerns', 'm-007')).toThrow(expect.objectContaining({ reason: 'NOT_A_RAIL' }));
    });

    it('rejects unknown sections and titles', () => {
      const { store } = boot('ADMIN');
      expect(() => store.addTitleToRail('nope', 'm-007')).toThrow(NotFoundError);
      expect(() => store.addTitleToRail('hs-horror', 'nope')).toThrow(NotFoundError);
    });
  });
});
