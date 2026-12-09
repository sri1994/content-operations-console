import { Injectable, computed, inject, signal } from '@angular/core';
import {
  ContentRailConfig,
  GridConfig,
  HeroBannerConfig,
  HomeSection,
  HomeSectionType,
  PreviewDevice,
  PromoBannerConfig,
  canManageHomeLayout,
  renumberSections,
  reorderSections,
  validateHomeLayout,
} from '@ops/shared/domain';
import { CatalogueRepositoryService, NotFoundError, PermissionDeniedError, generateId } from '../catalogue/catalogue-repository';
import { CurrentUserStore } from '../current-user.store';

export class WarningsNotAcknowledgedError extends Error {
  constructor() {
    super('Acknowledge the publishing warnings before setting the layout live');
    this.name = 'WarningsNotAcknowledgedError';
  }
}

export type RailRejection = 'NOT_A_RAIL' | 'NOT_PUBLISHED' | 'DUPLICATE';

const RAIL_REJECTION_MESSAGES: Readonly<Record<RailRejection, string>> = {
  NOT_A_RAIL: 'Titles can only be featured on a content rail',
  NOT_PUBLISHED: 'Only published titles can be featured on the home screen',
  DUPLICATE: 'This title is already on that rail',
};

export class RailAssignmentError extends Error {
  constructor(readonly reason: RailRejection) {
    super(RAIL_REJECTION_MESSAGES[reason]);
    this.name = 'RailAssignmentError';
  }
}

export type SectionConfigPatch = Partial<
  HeroBannerConfig & ContentRailConfig & GridConfig & PromoBannerConfig
>;

const SECTION_DEFAULTS: Readonly<Record<HomeSectionType, () => Pick<HomeSection, 'title' | 'type' | 'config'>>> = {
  HERO_BANNER: () => ({
    type: 'HERO_BANNER',
    title: 'Hero banner',
    config: { autoplay: true, rotationSeconds: 8, ctaLabel: 'Play now' },
  }),
  CONTENT_RAIL: () => ({
    type: 'CONTENT_RAIL',
    title: 'New rail',
    config: { cardSize: 'MEDIUM', showProgress: false },
  }),
  GRID: () => ({ type: 'GRID', title: 'New grid', config: { columns: 4 } }),
  PROMO_BANNER: () => ({
    type: 'PROMO_BANNER',
    title: 'Promo',
    config: { imageUrl: '', ctaLabel: 'Learn more', ctaUrl: '' },
  }),
};

/**
 * Working copy of the home layout. Edits stay in memory until {@link setLive} saves them
 * through the repository, which also enforces the role permission.
 */
@Injectable({ providedIn: 'root' })
export class HomeLayoutStore {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);

  private readonly _sections = signal<readonly HomeSection[]>(this.repo.homeSections());
  private readonly _selectedId = signal<string | null>(null);
  private readonly _device = signal<PreviewDevice>('SMART_TV');
  /** Fingerprint of the warnings the user acknowledged; stale as soon as the warnings change. */
  private readonly _ackedKey = signal<string | null>(null);

  readonly sections = this._sections.asReadonly();
  readonly device = this._device.asReadonly();
  readonly media = this.repo.mediaItems;

  readonly selectedSection = computed(
    () => this._sections().find((s) => s.id === this._selectedId()) ?? null,
  );
  readonly visibleSections = computed(() => this._sections().filter((s) => s.visible));
  readonly warnings = computed(() => validateHomeLayout(this._sections(), this.repo.mediaItems()));
  private readonly warningsKey = computed(() =>
    this.warnings()
      .map((w) => `${w.sectionId}:${w.mediaId}:${w.reason}`)
      .join('|'),
  );
  readonly warningsAcknowledged = computed(
    () => this.warnings().length > 0 && this._ackedKey() === this.warningsKey(),
  );
  readonly canManage = computed(() => canManageHomeLayout(this.user.role()));
  readonly canSetLive = computed(
    () => this.canManage() && (this.warnings().length === 0 || this.warningsAcknowledged()),
  );
  readonly dirty = computed(
    () => JSON.stringify(this._sections()) !== JSON.stringify(this.repo.homeSections()),
  );

  select(id: string | null): void {
    this._selectedId.set(id);
  }

  setDevice(device: PreviewDevice): void {
    this._device.set(device);
  }

  acknowledgeWarnings(): void {
    this._ackedKey.set(this.warnings().length > 0 ? this.warningsKey() : null);
  }

  addSection(type: HomeSectionType): HomeSection {
    const section = {
      ...SECTION_DEFAULTS[type](),
      id: generateId('hs'),
      order: this._sections().length,
      visible: true,
      mediaIds: [],
    } as HomeSection; // Defaults are built per type, so `config` matches `type`.
    this._sections.update((list) => [...list, section]);
    this._selectedId.set(section.id);
    return section;
  }

  removeSection(id: string): void {
    const list = this._sections();
    const index = list.findIndex((s) => s.id === id);
    if (index < 0) return;
    const next = renumberSections(list.filter((s) => s.id !== id));
    this._sections.set(next);
    if (this._selectedId() === id) this._selectedId.set(next[Math.min(index, next.length - 1)]?.id ?? null);
  }

  toggleVisibility(id: string): void {
    this.mutate(id, (s) => ({ ...s, visible: !s.visible }));
  }

  setTitle(id: string, title: string): void {
    this.mutate(id, (s) => ({ ...s, title }));
  }

  /** Merges keys into the section's config. Keys that don't belong to the section's type are ignored. */
  patchConfig(id: string, patch: SectionConfigPatch): void {
    this.mutate(id, (s) => {
      const allowed = Object.keys(s.config);
      const filtered = Object.fromEntries(Object.entries(patch).filter(([k]) => allowed.includes(k)));
      return { ...s, config: { ...s.config, ...filtered } } as HomeSection; // Keys were restricted to this type's config.
    });
  }

  assignMedia(id: string, mediaId: string): void {
    this.mutate(id, (s) => (s.mediaIds.includes(mediaId) ? s : { ...s, mediaIds: [...s.mediaIds, mediaId] }));
  }

  /**
   * Features a published title on a content rail and saves it straight away. Only that one change is
   * persisted, so unrelated unsaved edits in the working copy are never set live by accident.
   */
  addTitleToRail(sectionId: string, mediaId: string): void {
    if (!this.canManage()) {
      throw new PermissionDeniedError(`Role ${this.user.role()} may not change the home layout`);
    }
    const live = this.repo.homeSections();
    const section = live.find((s) => s.id === sectionId);
    if (!section) throw new NotFoundError(`Home section not found: ${sectionId}`);
    const item = this.repo.getById(mediaId);
    if (!item) throw new NotFoundError(`Media item not found: ${mediaId}`);
    if (section.type !== 'CONTENT_RAIL') throw new RailAssignmentError('NOT_A_RAIL');
    if (item.workflowState !== 'PUBLISHED') throw new RailAssignmentError('NOT_PUBLISHED');
    if (section.mediaIds.includes(mediaId)) throw new RailAssignmentError('DUPLICATE');
    this.repo.saveHomeSections(
      live.map((s) => (s.id === sectionId ? { ...s, mediaIds: [...s.mediaIds, mediaId] } : s)),
    );
    this.assignMedia(sectionId, mediaId);
  }

  unassignMedia(id: string, mediaId: string): void {
    this.mutate(id, (s) => ({ ...s, mediaIds: s.mediaIds.filter((m) => m !== mediaId) }));
  }

  reorder(from: number, to: number): void {
    this._sections.set(reorderSections(this._sections(), from, to));
  }

  moveUp(id: string): void {
    const i = this._sections().findIndex((s) => s.id === id);
    if (i > 0) this.reorder(i, i - 1);
  }

  moveDown(id: string): void {
    const i = this._sections().findIndex((s) => s.id === id);
    if (i >= 0) this.reorder(i, i + 1);
  }

  discardChanges(): void {
    this._sections.set(this.repo.homeSections());
    if (!this.selectedSection()) this._selectedId.set(null);
  }

  /** Saves the working layout as the live one. Throws if the role may not, or warnings are unacknowledged. */
  setLive(): void {
    if (!this.canManage()) {
      throw new PermissionDeniedError(`Role ${this.user.role()} may not set the home layout live`);
    }
    if (this.warnings().length > 0 && !this.warningsAcknowledged()) {
      throw new WarningsNotAcknowledgedError();
    }
    this.repo.saveHomeSections(this._sections());
    this._ackedKey.set(null);
  }

  private mutate(id: string, fn: (s: HomeSection) => HomeSection): void {
    this._sections.update((list) => list.map((s) => (s.id === id ? fn(s) : s)));
  }
}
