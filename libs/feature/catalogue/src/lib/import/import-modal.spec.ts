import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CatalogueRepositoryService, CurrentUserStore } from '@ops/shared/data-access';
import { MAX_IMPORT_BYTES, ImportModal, formatOf } from './import-modal';

const GOOD = {
  title: 'Import Alpha',
  type: 'MOVIE',
  shortSynopsis: 'Short',
  ageRating: 'PG',
  releaseYear: 2022,
  durationMinutes: 100,
  genres: ['Drama'],
};
const json = (rows: unknown): string => JSON.stringify(rows);

describe('ImportModal', () => {
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };

  let fixture: ComponentFixture<ImportModal>;
  let repo: CatalogueRepositoryService;
  let imported: number[];
  let closed: number;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const commitBtn = (): HTMLButtonElement => root().querySelector('.btn.primary') as HTMLButtonElement;

  function fileOf(name: string, body: string): File {
    return new File([body], name);
  }

  async function load(file: File): Promise<void> {
    await fixture.componentInstance.load(file);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  beforeEach(async () => {
    localStorage.clear();
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    fixture = TestBed.createComponent(ImportModal);
    repo = TestBed.inject(CatalogueRepositoryService);
    TestBed.inject(CurrentUserStore).setRole('EDITOR');
    imported = [];
    closed = 0;
    fixture.componentInstance.imported.subscribe((n) => imported.push(n));
    fixture.componentInstance.closed.subscribe(() => closed++);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
  });

  afterEach(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  it('opens the dialog and starts with commit disabled', () => {
    expect(root().querySelector('dialog')?.hasAttribute('open')).toBe(true);
    expect(commitBtn().disabled).toBe(true);
  });

  it('previews valid JSON rows and commits them as drafts', async () => {
    const before = repo.mediaItems().length;
    await load(fileOf('titles.json', json([GOOD, { ...GOOD, title: 'Import Beta' }])));
    expect(root().querySelector('.summary')?.textContent).toContain('2 valid · 0 invalid of 2 rows');
    expect(root().querySelectorAll('tbody tr').length).toBe(2);
    expect(commitBtn().disabled).toBe(false);
    commitBtn().click();
    expect(imported).toEqual([2]);
    expect(closed).toBe(1);
    expect(repo.mediaItems().length).toBe(before + 2);
    expect(repo.mediaItems().filter((m) => m.title.startsWith('Import ')).every((m) => m.workflowState === 'DRAFT')).toBe(true);
  });

  it('shows valid and invalid rows separately for a mixed file and commits only the valid ones', async () => {
    const before = repo.mediaItems().length;
    await load(fileOf('mixed.json', json([GOOD, { ...GOOD, title: '', releaseYear: 'abc' }])));
    expect(root().querySelector('.summary')?.textContent).toContain('1 valid · 1 invalid of 2 rows'); // two errors, one row
    root().querySelectorAll<HTMLButtonElement>('[role=tab]')[1].click();
    fixture.detectChanges();
    const cells = Array.from(root().querySelectorAll('tbody tr:first-child td')).map((c) => c.textContent?.trim());
    expect(cells[0]).toBe('2');
    commitBtn().click();
    expect(imported).toEqual([1]);
    expect(repo.mediaItems().length).toBe(before + 1);
  });

  it('parses CSV', async () => {
    const csv = 'title,type,shortSynopsis,ageRating,releaseYear,durationMinutes\nCsv One,MOVIE,Short,PG,2020,90\n';
    await load(fileOf('rows.csv', csv));
    expect(root().querySelector('.summary')?.textContent).toContain('1 valid');
  });

  it('opens on the invalid tab and disables commit when every row is invalid', async () => {
    await load(fileOf('bad.json', json([{ title: 'x' }])));
    expect(commitBtn().disabled).toBe(true);
    expect(root().querySelector('[role=tab][aria-selected=true]')?.textContent).toContain('Invalid');
    commitBtn().click();
    expect(imported).toEqual([]);
  });

  it.each([
    ['empty file', 'empty.json', ''],
    ['malformed JSON', 'broken.json', '{not json'],
    ['non-array JSON', 'obj.json', '{}'],
    ['CSV missing columns', 'cols.csv', 'title\nfoo\n'],
  ])('reports a file-level problem for %s', async (_label, name, body) => {
    await load(fileOf(name, body));
    expect(root().querySelector('.error[role=alert]')).not.toBeNull();
    expect(root().querySelector('.summary')).toBeNull();
    expect(commitBtn().disabled).toBe(true);
  });

  it('rejects unsupported extensions', async () => {
    await load(fileOf('notes.txt', 'hello'));
    expect(root().textContent).toContain('Unsupported file type');
    expect(commitBtn().disabled).toBe(true);
  });

  it('rejects oversized files', async () => {
    const big = new File(['x'], 'big.json');
    Object.defineProperty(big, 'size', { value: MAX_IMPORT_BYTES + 1 });
    await load(big);
    expect(root().textContent).toContain('too large');
  });

  it('replaces the previous preview when a new file is loaded', async () => {
    await load(fileOf('a.json', json([GOOD])));
    await load(fileOf('b.txt', 'nope'));
    expect(root().querySelector('.summary')).toBeNull();
    expect(commitBtn().disabled).toBe(true);
  });

  it('accepts a dropped file and toggles the drag highlight', async () => {
    const zone = root().querySelector('.drop') as HTMLElement;
    zone.dispatchEvent(new Event('dragover', { cancelable: true }));
    fixture.detectChanges();
    expect(zone.classList).toContain('dragging');
    const drop = new Event('drop', { cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: { item: () => fileOf('d.json', json([GOOD])) } } });
    zone.dispatchEvent(drop);
    await new Promise((r) => setTimeout(r, 25)); // FileReader completes on a macrotask
    fixture.detectChanges();
    expect(zone.classList).not.toContain('dragging');
    expect(root().querySelector('.summary')?.textContent).toContain('1 valid');
  });

  it('ignores a drop with no file', () => {
    const zone = root().querySelector('.drop') as HTMLElement;
    const drop = new Event('drop', { cancelable: true });
    Object.defineProperty(drop, 'dataTransfer', { value: { files: { item: () => null } } });
    zone.dispatchEvent(drop);
    fixture.detectChanges();
    expect(root().querySelector('.summary')).toBeNull();
  });

  it('flags titles that already exist in the catalogue as invalid', async () => {
    const existing = repo.mediaItems()[0];
    await load(fileOf('dupe.json', json([{ ...GOOD, title: existing.title, releaseYear: existing.releaseYear }])));
    expect(root().querySelector('.summary')?.textContent).toContain('0 valid · 1 invalid');
  });

  it('shows the permission message instead of throwing when commit is denied', async () => {
    await load(fileOf('a.json', json([GOOD])));
    jest.spyOn(repo, 'addMany').mockImplementation(() => {
      throw new Error('denied');
    });
    commitBtn().click();
    fixture.detectChanges();
    expect(root().textContent).toContain('Import failed');
    expect(closed).toBe(0);
  });

  it('clears state when closed', async () => {
    await load(fileOf('a.json', json([GOOD])));
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    expect(root().querySelector('.summary')).toBeNull();
  });

  it('emits closed on Esc', () => {
    const dialog = root().querySelector('dialog') as HTMLDialogElement;
    dialog.dispatchEvent(new Event('cancel', { cancelable: true }));
    expect(closed).toBe(1);
  });

  it('formatOf recognises extensions case-insensitively', () => {
    expect(formatOf('A.JSON')).toBe('json');
    expect(formatOf('a.csv')).toBe('csv');
    expect(formatOf('a.xlsx')).toBeNull();
    expect(formatOf('noext')).toBeNull();
  });
});
