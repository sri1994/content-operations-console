import { Component, ChangeDetectionStrategy, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  SortState,
  TableColumn,
  UiCellDirective,
  UiDataTableComponent,
} from './data-table';

interface Row {
  id: string;
  title: string;
  year: number | null;
}

const ROWS: Row[] = [
  { id: 'a', title: 'Bravo', year: 2020 },
  { id: 'b', title: 'alpha', year: 2022 },
  { id: 'c', title: 'Charlie', year: null },
];

const COLUMNS: TableColumn<Row>[] = [
  { key: 'title', header: 'Title', sortable: true },
  { key: 'year', header: 'Year', sortable: true },
  { key: 'id', header: 'ID' },
];

@Component({
  imports: [UiDataTableComponent, UiCellDirective],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ops-data-table
      [columns]="columns"
      [rows]="rows()"
      [rowKey]="rowKey"
      [selectable]="selectable()"
      [sort]="sort()"
      [clickableRows]="true"
      (sortChange)="sorts.push($event)"
      (selectionChange)="selections.push($event)"
      (rowClick)="clicks.push($event)"
    >
      <ng-template opsCell="id" let-row let-value="value">
        <b class="custom">{{ value }}:{{ row.title }}</b>
      </ng-template>
      <p opsEmpty class="empty-slot">Nothing here</p>
    </ops-data-table>
  `,
})
class HostComponent {
  columns = COLUMNS;
  rows = signal<Row[]>(ROWS);
  selectable = signal(true);
  sort = signal<SortState | null>(null);
  rowKey = (r: Row) => r.id;
  sorts: (SortState | null)[] = [];
  selections: string[][] = [];
  clicks: Row[] = [];
}

describe('UiDataTableComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;

  const titles = () =>
    Array.from(el.querySelectorAll('tbody tr')).map(
      (tr) => tr.querySelectorAll('td')[host.selectable() ? 1 : 0].textContent?.trim(),
    );
  const headerBtn = (i: number) =>
    el.querySelectorAll<HTMLButtonElement>('th button.sort')[i];

  async function update(fn?: () => void): Promise<void> {
    fn?.();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    await update();
  });

  it('renders headers and rows', () => {
    expect(el.querySelectorAll('th[scope="col"]')).toHaveLength(3);
    expect(titles()).toEqual(['Bravo', 'alpha', 'Charlie']);
    expect(el.querySelector('.empty')).toBeNull();
  });

  it('projects custom cell templates with row and value context', () => {
    const custom = Array.from(el.querySelectorAll('.custom')).map((e) => e.textContent);
    expect(custom).toEqual(['a:Bravo', 'b:alpha', 'c:Charlie']);
  });

  it('cycles sort asc → desc → none and emits each change', async () => {
    headerBtn(0).click();
    await update();
    expect(titles()).toEqual(['alpha', 'Bravo', 'Charlie']);
    expect(el.querySelectorAll('th')[1].getAttribute('aria-sort')).toBe('ascending');

    headerBtn(0).click();
    await update();
    expect(titles()).toEqual(['Charlie', 'Bravo', 'alpha']);
    expect(el.querySelectorAll('th')[1].getAttribute('aria-sort')).toBe('descending');

    headerBtn(0).click();
    await update();
    expect(titles()).toEqual(['Bravo', 'alpha', 'Charlie']);
    expect(host.sorts).toEqual([
      { key: 'title', dir: 'asc' },
      { key: 'title', dir: 'desc' },
      null,
    ]);
  });

  it('sorts numerically and places empty values last when ascending', async () => {
    headerBtn(1).click();
    await update();
    expect(titles()).toEqual(['Bravo', 'alpha', 'Charlie']);
    headerBtn(1).click();
    await update();
    expect(titles()).toEqual(['alpha', 'Bravo', 'Charlie']);
  });

  it('does not render a sort button for non-sortable columns', () => {
    expect(el.querySelectorAll('th button.sort')).toHaveLength(2);
    expect(el.querySelectorAll('th')[3].getAttribute('aria-sort')).toBeNull();
  });

  it('selects and deselects a row and emits the keys', async () => {
    const boxes = () => el.querySelectorAll<HTMLInputElement>('tbody input[type=checkbox]');
    boxes()[1].click();
    await update();
    boxes()[0].click();
    await update();
    boxes()[1].click();
    await update();
    expect(host.selections).toEqual([['b'], ['b', 'a'], ['a']]);
    expect(el.querySelectorAll('tr.selected')).toHaveLength(1);
  });

  it('select-all toggles all rows and shows indeterminate for partial selection', async () => {
    const all = el.querySelector<HTMLInputElement>('thead input[type=checkbox]') as HTMLInputElement;
    el.querySelector<HTMLInputElement>('tbody input[type=checkbox]')?.click();
    await update();
    expect(all.indeterminate).toBe(true);

    all.click();
    await update();
    expect(host.selections.at(-1)).toEqual(['a', 'b', 'c']);
    expect(all.checked).toBe(true);
    expect(all.indeterminate).toBe(false);

    all.click();
    await update();
    expect(host.selections.at(-1)).toEqual([]);
  });

  it('checkbox clicks do not trigger rowClick, but row clicks and Enter do', async () => {
    el.querySelector<HTMLInputElement>('tbody input[type=checkbox]')?.click();
    expect(host.clicks).toHaveLength(0);
    const row = el.querySelector('tbody tr') as HTMLElement;
    row.click();
    row.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter' }));
    expect(host.clicks).toEqual([ROWS[0], ROWS[0]]);
  });

  it('hides the selection column when not selectable', async () => {
    await update(() => host.selectable.set(false));
    expect(el.querySelector('input[type=checkbox]')).toBeNull();
    expect(titles()).toEqual(['Bravo', 'alpha', 'Charlie']);
  });

  it('shows the projected empty state and disables select-all with no rows', async () => {
    await update(() => host.rows.set([]));
    expect(el.querySelector('.empty-slot')?.textContent).toContain('Nothing here');
    expect(el.querySelectorAll('tbody tr')).toHaveLength(0);
    expect(el.querySelector<HTMLInputElement>('thead input')?.disabled).toBe(true);
  });

  it('honours a controlled sort input', async () => {
    await update(() => host.sort.set({ key: 'title', dir: 'desc' }));
    expect(titles()).toEqual(['Charlie', 'Bravo', 'alpha']);
  });

  it('ignores a sort key that matches no column', async () => {
    await update(() => host.sort.set({ key: 'nope', dir: 'asc' }));
    expect(titles()).toEqual(['Bravo', 'alpha', 'Charlie']);
  });
});
