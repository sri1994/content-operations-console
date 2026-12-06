import { TestBed } from '@angular/core/testing';
import { CurrentUserStore } from '../current-user.store';
import { BulkImportService, ImportResult, parseCsv } from './bulk-import';
import { CatalogueRepositoryService } from './catalogue-repository';

const HEADER = 'title,type,shortSynopsis,ageRating,releaseYear,durationMinutes,genres,tags,longSynopsis';
const csv = (...rows: string[]): string => [HEADER, ...rows].join('\n');
const HEADER6 = 'title,type,shortSynopsis,ageRating,releaseYear,durationMinutes';
const csv6 = (...rows: string[]): string => [HEADER6, ...rows].join('\n');
const GOOD6 = 'Brand New Film,MOVIE,A short one.,PG,1999,95';
const GOOD = 'Brand New Film,MOVIE,A short one.,PG,1999,95,Drama|Mystery,noir|classic,A long synopsis.';

const jsonItem = (over: Record<string, unknown> = {}): Record<string, unknown> => ({
  title: 'JSON Film',
  type: 'MOVIE',
  shortSynopsis: 'Short',
  ageRating: 'G',
  releaseYear: 1980,
  durationMinutes: 80,
  genres: ['Comedy'],
  ...over,
});

describe('BulkImportService', () => {
  let service: BulkImportService;
  let repo: CatalogueRepositoryService;

  function setup(role: 'EDITOR' | 'SENIOR_EDITOR' | 'ADMIN' = 'EDITOR'): void {
    localStorage.clear();
    TestBed.resetTestingModule();
    TestBed.inject(CurrentUserStore).setRole(role);
    service = TestBed.inject(BulkImportService);
    repo = TestBed.inject(CatalogueRepositoryService);
  }

  beforeEach(() => setup());

  const codes = (r: ImportResult): string[] => r.errors.map((e) => e.code);

  describe('parseCsv', () => {
    it('handles quotes, escaped quotes, embedded commas, newlines and CRLF', () => {
      expect(parseCsv('a,b\r\n"x, y","say ""hi"""\r\n"line1\nline2",z')).toEqual([
        ['a', 'b'],
        ['x, y', 'say "hi"'],
        ['line1\nline2', 'z'],
      ]);
    });

    it('strips a BOM and skips blank lines', () => {
      expect(parseCsv('﻿a,b\n\n1,2\n')).toEqual([['a', 'b'], ['1', '2']]);
    });

    it('throws on an unterminated quote and on a stray quote', () => {
      expect(() => parseCsv('a,"b')).toThrow();
      expect(() => parseCsv('ab"c,d')).toThrow();
    });
  });

  describe('valid imports', () => {
    it('parses CSV rows into DRAFT items with list splitting and a readiness score', () => {
      const r = service.parse(csv(GOOD), 'csv');
      expect(r.errors).toEqual([]);
      expect(r.totalRows).toBe(1);
      expect(r.valid[0]).toMatchObject({
        title: 'Brand New Film',
        type: 'MOVIE',
        workflowState: 'DRAFT',
        genres: ['Drama', 'Mystery'],
        tags: ['noir', 'classic'],
        releaseYear: 1999,
      });
      expect(r.valid[0].id).toMatch(/^m-/);
      expect(r.valid[0].readinessScore).toBeGreaterThan(0);
    });

    it('accepts quoted commas, case-insensitive headers and extra unknown columns', () => {
      const text = 'TITLE,Type,shortsynopsis,AGERATING,releaseyear,durationminutes,extra\n"Hello, World",series,"Short, sweet",R,2001,30,ignored';
      const r = service.parse(text, 'csv');
      expect(r.errors).toEqual([]);
      expect(r.valid[0]).toMatchObject({ title: 'Hello, World', type: 'SERIES', seasons: [] });
    });

    it('parses JSON arrays', () => {
      const r = service.parse(JSON.stringify([jsonItem(), jsonItem({ title: 'Other' })]), 'json');
      expect(r.errors).toEqual([]);
      expect(r.valid.map((m) => m.title)).toEqual(['JSON Film', 'Other']);
    });

    it('does not write anything until commit', () => {
      service.parse(csv(GOOD), 'csv');
      expect(repo.mediaItems()).toHaveLength(18);
    });

    it('commit adds valid rows as drafts and logs an import', () => {
      const r = service.parse(csv(GOOD), 'csv');
      expect(service.commit(r)).toBe(1);
      expect(repo.mediaItems()).toHaveLength(19);
      expect(repo.auditLogs()[0].action).toBe('IMPORT');
    });

    it('commit of an all-invalid result adds nothing', () => {
      const before = repo.auditLogs().length;
      expect(service.commit(service.parse(csv6('x,BAD,,,,'), 'csv'))).toBe(0);
      expect(repo.auditLogs()).toHaveLength(before);
    });

    it('commit skips rows that became duplicates after parsing', () => {
      const r = service.parse(csv(GOOD), 'csv');
      service.commit(r);
      expect(service.commit(r)).toBe(0);
      expect(repo.mediaItems()).toHaveLength(19);
    });

  });

  describe('malformed input is rejected with file-level errors', () => {
    it.each(['json', 'csv'] as const)('rejects empty %s input', (format) => {
      for (const text of ['', '   \n  ']) {
        const r = service.parse(text, format);
        expect(r.valid).toEqual([]);
        expect(codes(r)).toEqual(['MALFORMED_INPUT']);
        expect(r.errors[0].row).toBe(0);
      }
    });

    it.each([
      ['truncated JSON', '[{"title": "x"'],
      ['not-JSON text', 'hello'],
      ['a JSON object, not an array', '{"title":"x"}'],
      ['a JSON primitive', '42'],
      ['an empty JSON array', '[]'],
    ])('rejects %s', (_label, text) => {
      const r = service.parse(text, 'json');
      expect(r.valid).toEqual([]);
      expect(codes(r)).toEqual(['MALFORMED_INPUT']);
    });

    it.each([
      ['an unterminated quote', csv('"Broken,MOVIE,Short,PG,1999,90')],
      ['a stray quote', csv('Bro"ken,MOVIE,Short,PG,1999,90')],
      ['a missing required column', 'title,type\nx,MOVIE'],
      ['a header with no data rows', HEADER],
    ])('rejects CSV with %s', (_label, text) => {
      const r = service.parse(text, 'csv');
      expect(r.valid).toEqual([]);
      expect(codes(r)).toEqual(['MALFORMED_INPUT']);
    });

    it('names the missing CSV columns', () => {
      expect(service.parse('title,type\nx,MOVIE', 'csv').errors[0].message).toMatch(/shortSynopsis.*ageRating/);
    });

    it('flags non-object JSON rows but keeps valid ones', () => {
      const r = service.parse(JSON.stringify([jsonItem(), 'oops', null, [1]]), 'json');
      expect(r.valid).toHaveLength(1);
      expect(r.errors.map((e) => e.row)).toEqual([2, 3, 4]);
      expect(codes(r)).toEqual(['MALFORMED_INPUT', 'MALFORMED_INPUT', 'MALFORMED_INPUT']);
    });

    it('flags CSV rows with the wrong number of columns', () => {
      const r = service.parse(csv(GOOD, 'only,three,cells'), 'csv');
      expect(r.valid).toHaveLength(1);
      expect(r.errors[0]).toMatchObject({ row: 2, code: 'MALFORMED_INPUT' });
    });
  });

  describe('schema validation', () => {
    it('reports every problem in a row with row number and field', () => {
      const r = service.parse(csv6(',MOVIE,,PG,1999,90'), 'csv');
      expect(r.valid).toHaveLength(0);
      expect(r.errors.map((e) => [e.row, e.field, e.code])).toEqual([
        [1, 'title', 'MISSING_FIELD'],
        [1, 'shortSynopsis', 'MISSING_FIELD'],
      ]);
    });

    it.each([
      ['type', { type: 'DOCUMENTARY' }],
      ['ageRating', { ageRating: 'NC-99' }],
      ['releaseYear', { releaseYear: 1700 }],
      ['releaseYear', { releaseYear: new Date().getFullYear() + 6 }],
      ['releaseYear', { releaseYear: 1999.5 }],
      ['releaseYear', { releaseYear: '1999' }],
      ['durationMinutes', { durationMinutes: -1 }],
      ['durationMinutes', { durationMinutes: null }],
      ['genres', { genres: 'Drama' }],
      ['genres', { genres: [1, 2] }],
      ['title', { title: 42 }],
    ])('rejects an invalid %s', (field, over) => {
      const r = service.parse(JSON.stringify([jsonItem(over)]), 'json');
      expect(r.valid).toHaveLength(0);
      expect(r.errors.some((e) => e.field === field)).toBe(true);
    });

    it('accepts boundary years and a zero duration', () => {
      const max = new Date().getFullYear() + 5;
      const r = service.parse(
        JSON.stringify([
          jsonItem({ title: 'A', releaseYear: 1888, durationMinutes: 0 }),
          jsonItem({ title: 'B', releaseYear: max }),
        ]),
        'json',
      );
      expect(r.errors).toEqual([]);
      expect(r.valid).toHaveLength(2);
    });

    it('rejects non-numeric CSV numbers', () => {
      const r = service.parse(csv6('X,MOVIE,Short,PG,nineteen,90'), 'csv');
      expect(r.errors[0]).toMatchObject({ field: 'releaseYear', code: 'INVALID_VALUE' });
    });

    it('treats a blank required CSV cell as missing', () => {
      const r = service.parse(csv6('X,MOVIE,Short,PG,,90'), 'csv');
      expect(r.errors[0]).toMatchObject({ field: 'releaseYear', code: 'MISSING_FIELD' });
    });
  });

  describe('duplicate detection', () => {
    it('flags titles already in the catalogue, ignoring case and whitespace', () => {
      const r = service.parse(
        JSON.stringify([jsonItem({ title: '  nosferatu ', releaseYear: 1922 })]),
        'json',
      );
      expect(r.valid).toHaveLength(0);
      expect(r.errors[0]).toMatchObject({ code: 'DUPLICATE_TITLE', row: 1, field: 'title' });
      expect(r.errors[0].message).toMatch(/already exists/);
    });

    it('allows the same title with a different year', () => {
      const r = service.parse(JSON.stringify([jsonItem({ title: 'Nosferatu', releaseYear: 1979 })]), 'json');
      expect(r.errors).toEqual([]);
    });

    it('flags duplicates within the same file, pointing at the first row', () => {
      const r = service.parse(csv(GOOD, GOOD.toUpperCase().replace('BRAND NEW FILM', 'brand  new film')), 'csv');
      expect(r.valid).toHaveLength(1);
      expect(r.errors[0]).toMatchObject({ code: 'DUPLICATE_TITLE', row: 2 });
      expect(r.errors[0].message).toMatch(/row 1/);
    });

    it('does not treat an invalid row as the first occurrence', () => {
      const r = service.parse(
        JSON.stringify([jsonItem({ ageRating: 'XX' }), jsonItem()]),
        'json',
      );
      expect(r.valid).toHaveLength(1);
      expect(codes(r)).toEqual(['INVALID_VALUE']);
    });
  });

  describe('partial files', () => {
    it('returns valid rows alongside structured errors', () => {
      const r = service.parse(csv6(GOOD6, 'Bad,TV,Short,PG,1999,90', 'Nosferatu,MOVIE,Dup,PG,1922,90'), 'csv');
      expect(r.totalRows).toBe(3);
      expect(r.valid).toHaveLength(1);
      expect(r.errors.map((e) => [e.row, e.code])).toEqual([
        [2, 'INVALID_VALUE'],
        [3, 'DUPLICATE_TITLE'],
      ]);
      expect(service.commit(r)).toBe(1);
    });
  });
});
