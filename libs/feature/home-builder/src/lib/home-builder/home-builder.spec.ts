import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CatalogueRepositoryService, CurrentUserStore, HomeLayoutStore } from '@ops/shared/data-access';
import { UserRole } from '@ops/shared/domain';
import { HomeBuilder } from './home-builder';

describe('HomeBuilder', () => {
  let fixture: ComponentFixture<HomeBuilder>;
  let store: HomeLayoutStore;
  const el = () => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(s: string) => el().querySelector<T>(s);

  function boot(role: UserRole) {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(CurrentUserStore).setRole(role);
    store = TestBed.inject(HomeLayoutStore);
    fixture = TestBed.createComponent(HomeBuilder);
    fixture.detectChanges();
  }

  function addDraftToRail() {
    const draft = TestBed.inject(CatalogueRepositoryService)
      .mediaItems()
      .find((m) => m.workflowState === 'DRAFT');
    if (!draft) throw new Error('seed has no draft');
    store.assignMedia('hs-horror', draft.id);
    fixture.detectChanges();
  }

  describe('as ADMIN', () => {
    beforeEach(() => boot('ADMIN'));

    it('renders the split workspace with the sidebar and preview', () => {
      expect(q('ops-section-sidebar')).not.toBeNull();
      expect(q('ops-section-config-panel')).not.toBeNull();
      expect(q('ops-device-preview-frame ops-home-preview')).not.toBeNull();
    });

    it('switches device modes and updates the viewport frame', () => {
      const radios = el().querySelectorAll<HTMLButtonElement>('[role=radio]');
      expect(Array.from(radios).map((r) => r.textContent?.trim())).toEqual(['Smart TV', 'Web Desktop', 'Mobile App']);
      expect(radios[0].getAttribute('aria-checked')).toBe('true');

      radios[2].click();
      fixture.detectChanges();
      expect(store.device()).toBe('MOBILE_APP');
      expect(radios[2].getAttribute('aria-checked')).toBe('true');
      expect(q('.viewport')?.style.width).toBe('390px');

      radios[1].click();
      fixture.detectChanges();
      expect(q('.viewport')?.style.width).toBe('1440px');
      expect(q('.viewport')?.style.height).toBe('900px');
    });

    it('hides hidden sections from the preview', () => {
      expect(q('.promo')).not.toBeNull();
      store.toggleVisibility('hs-promo');
      fixture.detectChanges();
      expect(q('.promo')).toBeNull();
    });

    it('requires acknowledgment before going live when warnings exist, and resets it on change', () => {
      addDraftToRail();
      const live = () => Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Set live');
      expect(q('[role=alert]')).not.toBeNull();
      expect(live()?.disabled).toBe(true);

      const ack = q<HTMLInputElement>('.ack input');
      ack?.click();
      fixture.detectChanges();
      expect(live()?.disabled).toBe(false);
      expect(q<HTMLInputElement>('.ack input')?.disabled).toBe(true);

      store.assignMedia('hs-westerns', store.warnings()[0].mediaId);
      fixture.detectChanges();
      expect(live()?.disabled).toBe(true);
      expect(q<HTMLInputElement>('.ack input')?.checked).toBe(false);
    });

    it('sets the layout live and confirms', () => {
      store.toggleVisibility('hs-promo');
      store.acknowledgeWarnings(); // the seed layout already carries unpublished titles
      fixture.detectChanges();
      Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Set live')?.click();
      fixture.detectChanges();
      expect(q('.banner.ok')?.textContent).toContain('now live');
      expect(TestBed.inject(CatalogueRepositoryService).homeSections()[3].visible).toBe(false);
    });

    it('shows discard only when dirty', () => {
      const discard = () => Array.from(el().querySelectorAll('button')).find((b) => b.textContent?.trim() === 'Discard changes');
      expect(discard()).toBeUndefined();
      store.removeSection('hs-hero');
      fixture.detectChanges();
      discard()?.click();
      fixture.detectChanges();
      expect(store.sections()).toHaveLength(4);
    });
  });

  describe('as EDITOR', () => {
    beforeEach(() => boot('EDITOR'));

    it('explains the restriction and disables Set live', () => {
      expect(q('.banner.info')?.textContent).toContain('cannot set it live');
      const live = Array.from(el().querySelectorAll<HTMLButtonElement>('button')).find((b) => b.textContent?.trim() === 'Set live');
      expect(live?.disabled).toBe(true);
    });

    it('surfaces a denial from the service layer', () => {
      store.toggleVisibility('hs-promo');
      (fixture.componentInstance as unknown as { setLive(): void }).setLive();
      fixture.detectChanges();
      expect(q('.banner.err')?.textContent).toContain('may not');
    });
  });
});
