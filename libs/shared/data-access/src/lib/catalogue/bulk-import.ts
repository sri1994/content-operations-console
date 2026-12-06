import { Injectable, inject } from '@angular/core';
import { MEDIA_TYPES, MediaItem } from '@ops/shared/domain';
import { CatalogueRepositoryService, generateId } from './catalogue-repository';

export type ImportFormat = 'json' | 'csv';
export type ImportErrorCode =
  | 'MALFORMED_INPUT'
  | 'MISSING_FIELD'
  | 'INVALID_VALUE'
  | 'DUPLICATE_TITLE';

export interface ImportRowError {
  /** 1-based data row (CSV header excluded); 0 for file-level errors. */
  row: number;
  field?: string;
  code: ImportErrorCode;
  message: string;
}

export interface ImportResult {
  valid: MediaItem[];
  errors: ImportRowError[];
  totalRows: number;
}

/** Same set the badge component styles. */
export const IMPORT_AGE_RATINGS = ['G', 'PG', 'PG-13', 'R', 'TV-MA'] as const;
export const MIN_RELEASE_YEAR = 1888;

const REQUIRED_COLUMNS = ['title', 'type', 'shortSynopsis', 'ageRating', 'releaseYear', 'durationMinutes'] as const;
const STRING_COLUMNS = ['longSynopsis', 'posterUrl', 'backdropUrl'] as const;
const LIST_COLUMNS = ['genres', 'subgenres', 'tags', 'keywords', 'highlights'] as const;
const NUMBER_COLUMNS = ['releaseYear', 'durationMinutes'];
const ALL_COLUMNS: readonly string[] = [
  ...REQUIRED_COLUMNS,
  ...STRING_COLUMNS,
  ...LIST_COLUMNS,
];

type RawRecord = Record<string, unknown>;

class CsvParseError extends Error {}

/** RFC 4180 parser: quoted fields, escaped quotes, embedded commas and newlines. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let inQuotes = false;
  let i = text.charCodeAt(0) === 0xfeff ? 1 : 0;

  const endField = (): void => {
    row.push(field);
    field = '';
  };
  const endRow = (): void => {
    endField();
    // Skip blank lines.
    if (!(row.length === 1 && row[0].trim() === '')) rows.push(row);
    row = [];
  };

  for (; i < text.length; i++) {
    const c = text[i];
    if (inQuotes) {
      if (c === '"') {
        if (text[i + 1] === '"') {
          field += '"';
          i++;
        } else {
          inQuotes = false;
        }
      } else {
        field += c;
      }
    } else if (c === '"') {
      if (field !== '') throw new CsvParseError('Unexpected quote inside an unquoted field');
      inQuotes = true;
    } else if (c === ',') {
      endField();
    } else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      endRow();
    } else {
      field += c;
    }
  }
  if (inQuotes) throw new CsvParseError('Unterminated quoted field');
  if (field !== '' || row.length > 0) endRow();
  return rows;
}

const fileError = (message: string, code: ImportErrorCode = 'MALFORMED_INPUT'): ImportResult => ({
  valid: [],
  errors: [{ row: 0, code, message }],
  totalRows: 0,
});

const normTitle = (title: string, year: number): string =>
  `${title.trim().toLowerCase().replace(/\s+/g, ' ')}|${year}`;

function csvToRecords(rows: string[][]): { records: (RawRecord | ImportRowError)[]; fatal?: string } {
  const [header, ...data] = rows;
  const canonical = new Map(ALL_COLUMNS.map((c) => [c.toLowerCase(), c]));
  const columns = header.map((h) => canonical.get(h.trim().toLowerCase()));
  const missing = REQUIRED_COLUMNS.filter((c) => !columns.includes(c));
  if (missing.length > 0) return { records: [], fatal: `Missing required column(s): ${missing.join(', ')}` };

  const records = data.map((cells, idx): RawRecord | ImportRowError => {
    if (cells.length !== header.length) {
      return {
        row: idx + 1,
        code: 'MALFORMED_INPUT',
        message: `Expected ${header.length} columns but found ${cells.length}`,
      };
    }
    const rec: RawRecord = {};
    columns.forEach((col, ci) => {
      const value = cells[ci].trim();
      if (!col || value === '') return;
      if ((LIST_COLUMNS as readonly string[]).includes(col)) {
        rec[col] = value.split('|').map((v) => v.trim()).filter(Boolean);
      } else if (NUMBER_COLUMNS.includes(col)) {
        rec[col] = Number(value);
      } else {
        rec[col] = value;
      }
    });
    return rec;
  });
  return { records };
}

const isRowError = (v: RawRecord | ImportRowError): v is ImportRowError =>
  typeof v['row'] === 'number' && typeof v['code'] === 'string' && typeof v['message'] === 'string';

function validate(rec: RawRecord, row: number): { item?: MediaItem; errors: ImportRowError[] } {
  const errors: ImportRowError[] = [];
  const fail = (field: string, code: ImportErrorCode, message: string): void => {
    errors.push({ row, field, code, message });
  };
  const isBlank = (v: unknown): boolean => v === undefined || v === null || (typeof v === 'string' && v.trim() === '');

  const str = (field: string, required: boolean): string => {
    const v = rec[field];
    if (isBlank(v)) {
      if (required) fail(field, 'MISSING_FIELD', `"${field}" is required`);
      return '';
    }
    if (typeof v !== 'string') {
      fail(field, 'INVALID_VALUE', `"${field}" must be text`);
      return '';
    }
    return v.trim();
  };
  const list = (field: string): string[] => {
    const v = rec[field];
    if (v === undefined || v === null) return [];
    if (!Array.isArray(v) || !v.every((x) => typeof x === 'string')) {
      fail(field, 'INVALID_VALUE', `"${field}" must be a list of text values`);
      return [];
    }
    return (v as string[]).map((x) => x.trim()).filter(Boolean);
  };
  const int = (field: string, min: number, max: number): number => {
    const v = rec[field];
    if (isBlank(v)) {
      fail(field, 'MISSING_FIELD', `"${field}" is required`);
      return 0;
    }
    if (typeof v !== 'number' || !Number.isInteger(v) || v < min || v > max) {
      fail(field, 'INVALID_VALUE', `"${field}" must be a whole number between ${min} and ${max}`);
      return 0;
    }
    return v;
  };

  const title = str('title', true);
  const typeRaw = str('type', true).toUpperCase();
  const shortSynopsis = str('shortSynopsis', true);
  const ageRating = str('ageRating', true);
  const releaseYear = int('releaseYear', MIN_RELEASE_YEAR, new Date().getFullYear() + 5);
  const durationMinutes = int('durationMinutes', 0, 100000);
  const longSynopsis = str('longSynopsis', false);
  const posterUrl = str('posterUrl', false);
  const backdropUrl = str('backdropUrl', false);
  const genres = list('genres');
  const subgenres = list('subgenres');
  const tags = list('tags');
  const keywords = list('keywords');
  const highlights = list('highlights');

  const type = (MEDIA_TYPES as readonly string[]).includes(typeRaw) ? (typeRaw as MediaItem['type']) : undefined;
  if (typeRaw && !type) fail('type', 'INVALID_VALUE', `"type" must be one of ${MEDIA_TYPES.join(', ')}`);
  if (ageRating && !(IMPORT_AGE_RATINGS as readonly string[]).includes(ageRating)) {
    fail('ageRating', 'INVALID_VALUE', `"ageRating" must be one of ${IMPORT_AGE_RATINGS.join(', ')}`);
  }
  if (errors.length > 0 || !type) return { errors };

  const filled = [shortSynopsis, longSynopsis, posterUrl, backdropUrl].filter(Boolean).length +
    [genres, tags, keywords, highlights].filter((l) => l.length > 0).length;
  const item: MediaItem = {
    id: generateId('m'),
    type,
    title,
    shortSynopsis,
    longSynopsis,
    genres,
    subgenres,
    tags,
    keywords,
    highlights,
    ageRating,
    releaseYear,
    durationMinutes,
    posterUrl,
    backdropUrl,
    workflowState: 'DRAFT',
    readinessScore: Math.round((filled / 8) * 100),
    updatedAt: new Date().toISOString(),
  };
  if (type === 'SERIES') item.seasons = [];
  return { item, errors };
}

@Injectable({ providedIn: 'root' })
export class BulkImportService {
  private readonly repo = inject(CatalogueRepositoryService);

  /** Pure: validates and reports; nothing is written until `commit`. */
  parse(text: string, format: ImportFormat): ImportResult {
    if (text.trim() === '') return fileError('Input is empty');
    const rawRows = format === 'json' ? this.fromJson(text) : this.fromCsv(text);
    if ('errors' in rawRows) return rawRows;

    const result: ImportResult = { valid: [], errors: [], totalRows: rawRows.length };
    if (rawRows.length === 0) return fileError('No data rows found');

    const seen = new Map<string, number>();
    const existing = new Set(this.repo.mediaItems().map((m) => normTitle(m.title, m.releaseYear)));

    rawRows.forEach((entry, idx) => {
      const row = idx + 1;
      if (isRowError(entry)) {
        result.errors.push({ ...entry, row });
        return;
      }
      const { item, errors } = validate(entry, row);
      if (!item) {
        result.errors.push(...errors);
        return;
      }
      const key = normTitle(item.title, item.releaseYear);
      const firstRow = seen.get(key);
      if (existing.has(key) || firstRow !== undefined) {
        result.errors.push({
          row,
          field: 'title',
          code: 'DUPLICATE_TITLE',
          message: existing.has(key)
            ? `"${item.title}" (${item.releaseYear}) already exists in the catalogue`
            : `"${item.title}" (${item.releaseYear}) duplicates row ${firstRow}`,
        });
        return;
      }
      seen.set(key, row);
      result.valid.push(item);
    });
    return result;
  }

  /** Adds the valid rows as drafts. Re-checks duplicates in case the catalogue changed since parsing. Returns the number added. */
  commit(result: ImportResult): number {
    const existing = new Set(this.repo.mediaItems().map((m) => normTitle(m.title, m.releaseYear)));
    const toAdd = result.valid.filter((m) => !existing.has(normTitle(m.title, m.releaseYear)));
    this.repo.addMany(toAdd);
    return toAdd.length;
  }

  private fromJson(text: string): (RawRecord | ImportRowError)[] | ImportResult {
    let parsed: unknown;
    try {
      parsed = JSON.parse(text);
    } catch (e) {
      return fileError(`Invalid JSON: ${e instanceof Error ? e.message : 'parse error'}`);
    }
    if (!Array.isArray(parsed)) return fileError('JSON must be an array of media objects');
    return parsed.map((entry, idx): RawRecord | ImportRowError =>
      typeof entry === 'object' && entry !== null && !Array.isArray(entry)
        ? (entry as RawRecord)
        : { row: idx + 1, code: 'MALFORMED_INPUT', message: 'Row is not an object' },
    );
  }

  private fromCsv(text: string): (RawRecord | ImportRowError)[] | ImportResult {
    let rows: string[][];
    try {
      rows = parseCsv(text);
    } catch (e) {
      return fileError(`Invalid CSV: ${e instanceof Error ? e.message : 'parse error'}`);
    }
    if (rows.length === 0) return fileError('Input is empty');
    const { records, fatal } = csvToRecords(rows);
    return fatal ? fileError(fatal) : records;
  }
}
