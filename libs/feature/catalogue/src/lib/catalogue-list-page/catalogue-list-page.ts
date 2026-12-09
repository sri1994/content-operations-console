import { ChangeDetectionStrategy, Component, computed, effect, inject, signal, untracked } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { ActivatedRoute, Router } from '@angular/router';
import {
  CatalogueRepositoryService,
  CurrentUserStore,
  HomeLayoutStore,
  PermissionDeniedError,
  RailAssignmentError,
  ToastStore,
} from '@ops/shared/data-access';
import { MediaItem, canEditMedia, canManageHomeLayout } from '@ops/shared/domain';
import {
  CatalogueFilterState,
  EMPTY_CATALOGUE_FILTERS,
  SortState,
  TableColumn,
  UiBadgeComponent,
  UiCatalogueFiltersComponent,
  UiCellDirective,
  UiConfirmDialogComponent,
  UiDataTableComponent,
  UiPosterGridComponent,
  RailOption,
  UiRailPickerComponent,
  UiScoreRingComponent,
} from '@ops/shared/ui';
import { ImportModal } from '../import/import-modal';
import { MediaEditorDrawer } from '../editor/media-editor-drawer';
import { facetOptions, filterCatalogue } from '../query/catalogue-query';

export type CatalogueView = 'table' | 'grid';

@Component({
  selector: 'ops-catalogue-list-page',
  imports: [
    UiDataTableComponent,
    UiCellDirective,
    UiBadgeComponent,
    UiScoreRingComponent,
    UiCatalogueFiltersComponent,
    UiPosterGridComponent,
    UiConfirmDialogComponent,
    MediaEditorDrawer,
    ImportModal,
    UiRailPickerComponent,
  ],
  templateUrl: './catalogue-list-page.html',
  styleUrl: './catalogue-list-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogueListPage {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);
  private readonly router = inject(Router);
  private readonly route = inject(ActivatedRoute);
  private readonly toast = inject(ToastStore);
  private readonly params = toSignal(this.route.queryParamMap, { initialValue: this.route.snapshot.queryParamMap });
  private readonly layout = inject(HomeLayoutStore);

  // ---- state ----
  readonly query = signal('');
  readonly filters = signal<CatalogueFilterState>(EMPTY_CATALOGUE_FILTERS);
  readonly view = signal<CatalogueView>('table');
  readonly sort = signal<SortState | null>(null);
  readonly selectedKeys = signal<readonly string[]>([]);

  protected readonly editorOpen = signal(false);
  protected readonly editing = signal<MediaItem | null>(null);
  protected readonly importOpen = signal(false);
  protected readonly confirmBulkDelete = signal(false);
  protected readonly notice = signal<string | null>(null);
  /** The published title being featured, while the rail picker is open. */
  protected readonly featuring = signal<MediaItem | null>(null);

  // ---- derived ----
  readonly items = this.repo.mediaItems;
  readonly options = computed(() => facetOptions(this.items()));
  readonly filtered = computed(() => filterCatalogue(this.items(), this.query(), this.filters()));
  readonly canCreate = computed(() => canEditMedia(this.user.role(), 'DRAFT'));
  protected readonly canFeature = computed(() => canManageHomeLayout(this.user.role()));
  protected readonly railOptions = computed<RailOption[]>(() =>
    this.repo
      .homeSections()
      .filter((s) => s.type === 'CONTENT_RAIL')
      .map((s) => ({ id: s.id, title: s.title, count: s.mediaIds.length })),
  );
  /** Selection only counts rows still visible, so filtering never leaves hidden rows selected for deletion. */
  protected readonly selectedVisible = computed(() => {
    const visible = new Set(this.filtered().map((m) => m.id));
    return this.selectedKeys().filter((k) => visible.has(k));
  });

  protected readonly columns: readonly TableColumn<MediaItem>[] = [
    { key: 'title', header: 'Title', sortable: true },
    { key: 'type', header: 'Type', sortable: true, width: '6rem' },
    { key: 'genres', header: 'Genres', value: (m) => m.genres.join(', ') },
    { key: 'ageRating', header: 'Rating', sortable: true, width: '5rem' },
    { key: 'workflowState', header: 'State', sortable: true, width: '8rem' },
    { key: 'readinessScore', header: 'Readiness', sortable: true, width: '6rem' },
    { key: 'releaseYear', header: 'Year', sortable: true, width: '5rem' },
    { key: 'actions', header: 'Actions', value: () => '' },
  ];
  protected readonly rowKey = (m: MediaItem): string => m.id;

  constructor() {
    // Deep link: ?item=<id> opens that title's editor. Other features (e.g. quick search) use it.
    effect(() => {
      const id = this.params().get('item');
      if (id === null) return;
      untracked(() => {
        const item = this.repo.getById(id);
        if (item) {
          this.openEdit(item);
        } else {
          this.toast.show('That title no longer exists, so no editor was opened.', 'warning');
          this.clearItemParam();
        }
      });
    });
  }

  // ---- handlers ----
  protected onSearch(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.query.set(event.target.value);
  }

  protected openCreate(): void {
    this.editing.set(null);
    this.editorOpen.set(true);
  }

  protected openEdit(item: MediaItem): void {
    this.editing.set(item);
    this.editorOpen.set(true);
  }

  protected closeEditor(): void {
    this.editorOpen.set(false);
    this.clearItemParam();
  }

  /** Drops `?item=` so the same title can be opened again from a link. */
  private clearItemParam(): void {
    if (this.params().get('item') === null) return;
    void this.router.navigate([], {
      relativeTo: this.route,
      queryParams: { item: null },
      queryParamsHandling: 'merge',
      replaceUrl: true,
    });
  }

  /** Row actions must not also trigger the row's own click (open editor). */
  protected stop(event: Event): void {
    event.stopPropagation();
  }

  /** Table cell contexts are untyped, so narrow the row before use. */
  protected asItem(row: unknown): MediaItem | null {
    return typeof row === 'object' && row !== null && 'workflowState' in row && 'id' in row ? (row as MediaItem) : null;
  }

  /** Opens the AI Studio drawer for this title: the quality report, or the metadata enhancer. */
  protected openInAiStudio(item: MediaItem, drawer: 'quality' | 'enhance'): void {
    void this.router.navigate(['/ai-studio'], { queryParams: { item: item.id, drawer } });
  }

  protected openFeature(item: MediaItem): void {
    this.featuring.set(item);
  }

  protected featureOn(railId: string): void {
    const item = this.featuring();
    if (!item) return;
    try {
      this.layout.addTitleToRail(railId, item.id);
      const rail = this.railOptions().find((r) => r.id === railId);
      this.notice.set(`Featured "${item.title}" on ${rail?.title ?? 'the rail'}.`);
      this.featuring.set(null);
    } catch (e) {
      // Guard failures carry safe, fixed messages; anything else gets a generic one.
      this.notice.set(
        e instanceof RailAssignmentError || e instanceof PermissionDeniedError
          ? e.message
          : 'Could not feature this title. Please try again.',
      );
    }
  }

  protected onImported(count: number): void {
    this.importOpen.set(false);
    this.notice.set(`Imported ${count} ${count === 1 ? 'title' : 'titles'} as drafts.`);
  }

  protected bulkDelete(): void {
    let removed = 0;
    let denied = 0;
    for (const id of this.selectedVisible()) {
      try {
        this.repo.remove(id);
        removed++;
      } catch {
        denied++;
      }
    }
    this.confirmBulkDelete.set(false);
    this.selectedKeys.set([]);
    this.notice.set(
      denied > 0
        ? `Deleted ${removed}; ${denied} could not be deleted with your role.`
        : `Deleted ${removed} ${removed === 1 ? 'title' : 'titles'}.`,
    );
  }

  protected resetAll(): void {
    this.query.set('');
    this.filters.set(EMPTY_CATALOGUE_FILTERS);
  }
}
