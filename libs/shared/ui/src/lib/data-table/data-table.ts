import { NgTemplateOutlet } from '@angular/common';
import {
  ChangeDetectionStrategy,
  Component,
  Directive,
  TemplateRef,
  computed,
  contentChildren,
  inject,
  input,
  linkedSignal,
  output,
} from '@angular/core';

export type SortDirection = 'asc' | 'desc';
export interface SortState {
  key: string;
  dir: SortDirection;
}

export interface TableColumn<T> {
  key: string;
  header: string;
  sortable?: boolean;
  /** Accessor used for display and sorting; defaults to `row[key]`. */
  value?: (row: T) => string | number | null | undefined;
  width?: string;
}

export interface CellContext<T> {
  $implicit: T;
  row: T;
  value: string;
}

/** Marks an `<ng-template>` as the custom cell renderer for the column with this key. */
@Directive({ selector: 'ng-template[opsCell]' })
export class UiCellDirective {
  readonly key = input.required<string>({ alias: 'opsCell' });
  readonly template = inject<TemplateRef<CellContext<unknown>>>(TemplateRef);
}

function rawValue<T>(col: TableColumn<T>, row: T): unknown {
  if (col.value) return col.value(row);
  return typeof row === 'object' && row !== null
    ? (row as Record<string, unknown>)[col.key]
    : undefined;
}

const isEmpty = (v: unknown): boolean => v === null || v === undefined || v === '';

/** Empty values always sort last, whichever the direction. */
function compare(a: unknown, b: unknown, factor: number): number {
  const aEmpty = isEmpty(a);
  const bEmpty = isEmpty(b);
  if (aEmpty || bEmpty) return aEmpty === bEmpty ? 0 : aEmpty ? 1 : -1;
  if (typeof a === 'number' && typeof b === 'number') return factor * (a - b);
  return (
    factor * String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: 'base' })
  );
}

@Component({
  selector: 'ops-data-table',
  imports: [NgTemplateOutlet],
  templateUrl: './data-table.html',
  styleUrl: './data-table.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiDataTableComponent<T> {
  readonly columns = input.required<readonly TableColumn<T>[]>();
  readonly rows = input.required<readonly T[]>();
  readonly rowKey = input.required<(row: T) => string>();
  readonly selectable = input(false);
  readonly clickableRows = input(false);
  readonly selectedKeys = input<readonly string[]>([]);
  readonly sort = input<SortState | null>(null);

  readonly sortChange = output<SortState | null>();
  readonly selectionChange = output<string[]>();
  readonly rowClick = output<T>();

  private readonly cells = contentChildren(UiCellDirective);

  protected readonly sortState = linkedSignal<SortState | null>(() => this.sort());
  protected readonly selection = linkedSignal<readonly string[]>(() => this.selectedKeys());

  protected readonly templates = computed(
    () => new Map(this.cells().map((c) => [c.key(), c.template])),
  );

  protected readonly sortedRows = computed<readonly T[]>(() => {
    const rows = this.rows();
    const sort = this.sortState();
    const col = sort ? this.columns().find((c) => c.key === sort.key) : undefined;
    if (!sort || !col) return rows;
    const factor = sort.dir === 'asc' ? 1 : -1;
    // Array.prototype.sort is stable, so equal rows keep their input order.
    return [...rows].sort((a, b) => compare(rawValue(col, a), rawValue(col, b), factor));
  });

  protected readonly selectedCount = computed(() => {
    const keys = new Set(this.selection());
    return this.rows().filter((r) => keys.has(this.rowKey()(r))).length;
  });
  protected readonly allSelected = computed(
    () => this.rows().length > 0 && this.selectedCount() === this.rows().length,
  );
  protected readonly someSelected = computed(
    () => this.selectedCount() > 0 && !this.allSelected(),
  );

  protected display(col: TableColumn<T>, row: T): string {
    const v = rawValue(col, row);
    return v === null || v === undefined ? '' : String(v);
  }

  protected context(col: TableColumn<T>, row: T): CellContext<T> {
    return { $implicit: row, row, value: this.display(col, row) };
  }

  protected ariaSort(col: TableColumn<T>): 'ascending' | 'descending' | 'none' | null {
    if (!col.sortable) return null;
    const s = this.sortState();
    if (s?.key !== col.key) return 'none';
    return s.dir === 'asc' ? 'ascending' : 'descending';
  }

  protected sortIndicator(col: TableColumn<T>): string {
    const s = this.sortState();
    if (s?.key !== col.key) return '';
    return s.dir === 'asc' ? '▲' : '▼';
  }

  /** Cycles asc → desc → unsorted. */
  protected toggleSort(col: TableColumn<T>): void {
    if (!col.sortable) return;
    const s = this.sortState();
    let next: SortState | null;
    if (s?.key !== col.key) next = { key: col.key, dir: 'asc' };
    else next = s.dir === 'asc' ? { key: col.key, dir: 'desc' } : null;
    this.sortState.set(next);
    this.sortChange.emit(next);
  }

  protected isSelected(row: T): boolean {
    return this.selection().includes(this.rowKey()(row));
  }

  protected toggleRow(row: T): void {
    const key = this.rowKey()(row);
    const current = this.selection();
    const next = current.includes(key) ? current.filter((k) => k !== key) : [...current, key];
    this.selection.set(next);
    this.selectionChange.emit([...next]);
  }

  protected toggleAll(): void {
    const next = this.allSelected() ? [] : this.rows().map((r) => this.rowKey()(r));
    this.selection.set(next);
    this.selectionChange.emit([...next]);
  }
}
