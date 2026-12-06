import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  inject,
  input,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { BulkImportService, ImportFormat, ImportResult, PermissionDeniedError } from '@ops/shared/data-access';
import { TableColumn, UiDataTableComponent } from '@ops/shared/ui';
import { MediaItem } from '@ops/shared/domain';

export const MAX_IMPORT_BYTES = 5 * 1024 * 1024;

interface ErrorRow {
  key: string;
  row: number;
  field: string;
  message: string;
}

function readText(file: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(typeof reader.result === 'string' ? reader.result : '');
    reader.onerror = () => reject(reader.error);
    reader.readAsText(file);
  });
}

export function formatOf(fileName: string): ImportFormat | null {
  const ext = fileName.toLowerCase().split('.').pop();
  return ext === 'json' || ext === 'csv' ? ext : null;
}

/** Modal importer: pick or drop a JSON/CSV file, review valid vs invalid rows, then commit. */
@Component({
  selector: 'ops-import-modal',
  imports: [UiDataTableComponent],
  templateUrl: './import-modal.html',
  styleUrl: './import-modal.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ImportModal {
  private readonly importer = inject(BulkImportService);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly open = input.required<boolean>();
  readonly closed = output<void>();
  readonly imported = output<number>();

  protected readonly fileName = signal<string | null>(null);
  protected readonly result = signal<ImportResult | null>(null);
  protected readonly message = signal<string | null>(null);
  protected readonly dragging = signal(false);
  protected readonly tab = signal<'valid' | 'invalid'>('valid');

  protected readonly validRows = computed<readonly MediaItem[]>(() => this.result()?.valid ?? []);
  /** Row 0 is a file-level problem (empty file, bad JSON, missing columns), not a data row. */
  protected readonly fileProblem = computed(() => this.result()?.errors.find((e) => e.row === 0)?.message ?? null);
  protected readonly errorRows = computed<readonly ErrorRow[]>(() =>
    (this.result()?.errors ?? [])
      .filter((e) => e.row > 0)
      .map((e, i) => ({ key: `${e.row}-${e.field ?? ''}-${i}`, row: e.row, field: e.field ?? '', message: e.message })),
  );
  /** One bad row can have several errors; the summary counts rows, the table lists errors. */
  protected readonly invalidCount = computed(() => new Set(this.errorRows().map((e) => e.row)).size);
  protected readonly canCommit = computed(() => this.validRows().length > 0 && !this.fileProblem());

  protected readonly validColumns: readonly TableColumn<MediaItem>[] = [
    { key: 'title', header: 'Title' },
    { key: 'type', header: 'Type' },
    { key: 'releaseYear', header: 'Year' },
    { key: 'ageRating', header: 'Rating' },
  ];
  protected readonly errorColumns: readonly TableColumn<ErrorRow>[] = [
    { key: 'row', header: 'Row', width: '4rem' },
    { key: 'field', header: 'Field', width: '8rem' },
    { key: 'message', header: 'Problem' },
  ];
  protected readonly validKey = (m: MediaItem): string => m.id;
  protected readonly errorKey = (e: ErrorRow): string => e.key;

  constructor() {
    effect(() => {
      const el = this.dialog().nativeElement;
      if (this.open()) {
        if (!el.open) el.showModal();
      } else {
        if (el.open) el.close();
        this.reset();
      }
    });
  }

  protected onPick(event: Event): void {
    const input = event.target instanceof HTMLInputElement ? event.target : null;
    const file = input?.files?.item(0);
    if (file) void this.load(file);
    if (input) input.value = '';
  }

  protected onDragOver(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(true);
  }

  protected onDrop(event: DragEvent): void {
    event.preventDefault();
    this.dragging.set(false);
    const file = event.dataTransfer?.files.item(0);
    if (file) void this.load(file);
  }

  /** Validates the file, parses it, and shows the preview. Nothing is written until `commit`. */
  async load(file: File): Promise<void> {
    this.result.set(null);
    this.message.set(null);
    this.fileName.set(file.name);
    const format = formatOf(file.name);
    if (!format) return this.message.set('Unsupported file type. Choose a .json or .csv file.');
    if (file.size > MAX_IMPORT_BYTES) return this.message.set('File is too large (5 MB max).');
    try {
      const parsed = this.importer.parse(await readText(file), format);
      this.result.set(parsed);
      this.tab.set(parsed.valid.length === 0 && parsed.errors.length > 0 ? 'invalid' : 'valid');
    } catch {
      this.message.set('Could not read the file.');
    }
  }

  protected commit(): void {
    const result = this.result();
    if (!result || !this.canCommit()) return;
    try {
      const count = this.importer.commit(result);
      this.imported.emit(count);
      this.closed.emit();
    } catch (e) {
      this.message.set(e instanceof PermissionDeniedError ? e.message : 'Import failed. Please try again.');
    }
  }

  protected onNativeCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }

  private reset(): void {
    this.result.set(null);
    this.message.set(null);
    this.fileName.set(null);
    this.dragging.set(false);
    this.tab.set('valid');
  }
}
