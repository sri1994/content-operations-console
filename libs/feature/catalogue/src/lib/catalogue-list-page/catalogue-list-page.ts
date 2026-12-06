import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CatalogueRepositoryService, CurrentUserStore } from '@ops/shared/data-access';
import { MediaItem, canEditMedia } from '@ops/shared/domain';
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
  ],
  templateUrl: './catalogue-list-page.html',
  styleUrl: './catalogue-list-page.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class CatalogueListPage {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly user = inject(CurrentUserStore);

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

  // ---- derived ----
  readonly items = this.repo.mediaItems;
  readonly options = computed(() => facetOptions(this.items()));
  readonly filtered = computed(() => filterCatalogue(this.items(), this.query(), this.filters()));
  readonly canCreate = computed(() => canEditMedia(this.user.role(), 'DRAFT'));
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
  ];
  protected readonly rowKey = (m: MediaItem): string => m.id;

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
