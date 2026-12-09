import { TestBed } from '@angular/core/testing';
import { UserRole, readinessScoreOf } from '@ops/shared/domain';
import { CurrentUserStore } from '../current-user.store';
import {
  AUDIT_LOG_LIMIT,
  CatalogueRepositoryService,
  NewMediaItem,
  NotFoundError,
  PermissionDeniedError,
  STORAGE_KEYS,
  WorkflowRuleError,
} from './catalogue-repository';
import { createSeedAuditLogs, createSeedHomeSections, createSeedMedia } from './seed-catalogue';

const NEW_ITEM: NewMediaItem = {
  type: 'MOVIE',
  title: 'Test Film',
  shortSynopsis: 'Short.',
  longSynopsis: 'Long.',
  genres: ['Drama'],
  subgenres: [],
  tags: ['t'],
  keywords: ['k'],
  highlights: [],
  ageRating: 'PG',
  releaseYear: 1950,
  durationMinutes: 90,
  posterUrl: '/p.jpg',
  backdropUrl: '/b.jpg',
  readinessScore: 60,
};

/** Creates a fresh service instance (as after a page reload) acting as `role`. */
function boot(role: UserRole): CatalogueRepositoryService {
  TestBed.resetTestingModule();
  TestBed.inject(CurrentUserStore).setRole(role);
  return TestBed.inject(CatalogueRepositoryService);
}

describe('CatalogueRepositoryService', () => {
  beforeEach(() => localStorage.clear());

  describe('initial state', () => {
    it('loads the seed when storage is empty', () => {
      const repo = boot('EDITOR');
      expect(repo.mediaItems()).toHaveLength(18);
      expect(repo.homeSections()).toHaveLength(4);
      expect(repo.auditLogs().length).toBeGreaterThan(0);
    });

    it('returns home sections sorted by order', () => {
      const sections = createSeedHomeSections().reverse();
      localStorage.setItem(STORAGE_KEYS.home, JSON.stringify(sections));
      expect(boot('ADMIN').homeSections().map((s) => s.order)).toEqual([0, 1, 2, 3]);
    });

    it.each([
      ['malformed JSON', '{not json'],
      ['a non-array value', '{"a":1}'],
      ['an array of wrong shape', '[{"id":1}]'],
    ])('falls back to the seed on %s', (_label, raw) => {
      localStorage.setItem(STORAGE_KEYS.media, raw);
      localStorage.setItem(STORAGE_KEYS.home, raw);
      localStorage.setItem(STORAGE_KEYS.audit, raw);
      const repo = boot('EDITOR');
      expect(repo.mediaItems()).toHaveLength(18);
      expect(repo.homeSections()).toHaveLength(4);
    });

    it('accepts an empty stored catalogue', () => {
      localStorage.setItem(STORAGE_KEYS.media, '[]');
      expect(boot('EDITOR').mediaItems()).toHaveLength(0);
    });
  });

  describe('CRUD and persistence', () => {
    it('creates a DRAFT, updates signals, logs it and persists across instances', () => {
      const repo = boot('EDITOR');
      const created = repo.create({ ...NEW_ITEM });
      expect(created.workflowState).toBe('DRAFT');
      expect(repo.mediaItems()).toHaveLength(19);
      expect(repo.getById(created.id)?.title).toBe('Test Film');
      expect(repo.auditLogs()[0]).toMatchObject({ action: 'CREATE', actor: 'EDITOR', mediaId: created.id });

      const reloaded = boot('EDITOR');
      expect(reloaded.getById(created.id)?.title).toBe('Test Film');
      expect(reloaded.auditLogs()[0].action).toBe('CREATE');
    });

    it('ignores a smuggled workflowState on create', () => {
      const repo = boot('EDITOR');
      const created = repo.create({ ...NEW_ITEM, workflowState: 'PUBLISHED' } as NewMediaItem);
      expect(created.workflowState).toBe('DRAFT');
    });

    it('updates an item, bumps updatedAt and persists', () => {
      const repo = boot('EDITOR');
      const before = repo.getById('m-009');
      const after = repo.update('m-009', { longSynopsis: 'A proper long synopsis.' });
      expect(after.longSynopsis).toBe('A proper long synopsis.');
      expect(after.updatedAt).not.toBe(before?.updatedAt);
      expect(boot('EDITOR').getById('m-009')?.longSynopsis).toBe('A proper long synopsis.');
    });

    it('removes an item, scrubs it from home sections and persists', () => {
      const repo = boot('EDITOR');
      repo.remove('m-005'); // draft, also referenced by the horror rail
      expect(repo.getById('m-005')).toBeUndefined();
      expect(repo.homeSections().flatMap((s) => s.mediaIds)).not.toContain('m-005');
      const reloaded = boot('EDITOR');
      expect(reloaded.mediaItems()).toHaveLength(17);
      expect(reloaded.auditLogs()[0].action).toBe('DELETE');
    });

    it('throws NotFoundError for unknown ids without changing state', () => {
      const repo = boot('ADMIN');
      const count = repo.auditLogs().length;
      expect(() => repo.update('nope', { title: 'x' })).toThrow(NotFoundError);
      expect(() => repo.remove('nope')).toThrow(NotFoundError);
      expect(() => repo.transition('nope', 'IN_REVIEW')).toThrow(NotFoundError);
      expect(repo.auditLogs()).toHaveLength(count);
    });

    it('addMany stores items as drafts and logs one IMPORT entry', () => {
      const repo = boot('EDITOR');
      const extra = { ...NEW_ITEM, id: 'x1', workflowState: 'PUBLISHED' as const, updatedAt: 'now' };
      repo.addMany([extra]);
      expect(repo.getById('x1')?.workflowState).toBe('DRAFT');
      expect(repo.auditLogs()[0].action).toBe('IMPORT');
    });

    it('addMany with no items is a no-op', () => {
      const repo = boot('EDITOR');
      const count = repo.auditLogs().length;
      repo.addMany([]);
      expect(repo.auditLogs()).toHaveLength(count);
    });

    it('caps the audit log, keeping the newest entries first', () => {
      const repo = boot('ADMIN');
      for (let i = 0; i < AUDIT_LOG_LIMIT + 10; i++) repo.update('m-009', { title: `T${i}` });
      expect(repo.auditLogs()).toHaveLength(AUDIT_LOG_LIMIT);
      expect(repo.auditLogs()[0].summary).toBe(`Updated "T${AUDIT_LOG_LIMIT + 9}"`);
    });

    it('keeps working in memory when storage throws', () => {
      const repo = boot('EDITOR');
      const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      expect(() => repo.create({ ...NEW_ITEM })).not.toThrow();
      expect(repo.mediaItems()).toHaveLength(19);
      spy.mockRestore();
    });
  });

  describe('workflow transitions', () => {
    it('lets an editor submit a draft for review', () => {
      const repo = boot('EDITOR');
      expect(repo.transition('m-009', 'IN_REVIEW').workflowState).toBe('IN_REVIEW');
      expect(repo.auditLogs()[0]).toMatchObject({ action: 'TRANSITION', mediaId: 'm-009' });
    });

    it('lets a senior editor publish content in review', () => {
      const repo = boot('SENIOR_EDITOR');
      expect(repo.transition('m-006', 'PUBLISHED').workflowState).toBe('PUBLISHED');
    });

    it('denies an editor publishing, leaving state and audit log untouched', () => {
      const repo = boot('EDITOR');
      const logs = repo.auditLogs().length;
      expect(() => repo.transition('m-006', 'PUBLISHED')).toThrow(PermissionDeniedError);
      expect(repo.getById('m-006')?.workflowState).toBe('IN_REVIEW');
      expect(repo.auditLogs()).toHaveLength(logs);
    });

    it('denies transitions that are not in the table, even for admins', () => {
      expect(() => boot('ADMIN').transition('m-009', 'PUBLISHED')).toThrow(PermissionDeniedError);
      expect(() => boot('ADMIN').transition('m-009', 'DRAFT')).toThrow(PermissionDeniedError);
    });
  });

  describe('readiness score', () => {
    it('recomputes on update and ignores a caller-supplied score', () => {
      const repo = boot('ADMIN');
      const before = repo.getById('m-006')?.readinessScore;
      expect(before).toBe(100);
      const lowered = repo.update('m-006', { tags: [], keywords: [], readinessScore: 99 });
      expect(lowered.readinessScore).toBe(75);
      expect(repo.getById('m-006')?.readinessScore).toBe(75);
      expect(repo.update('m-006', { tags: ['x'] }).readinessScore).toBe(88);
    });

    it('seeds are scored by readinessScoreOf and at least two DRAFTs fall below 60', () => {
      const media = createSeedMedia();
      media.forEach((m) => expect(m.readinessScore).toBe(readinessScoreOf(m)));
      expect(media.filter((m) => m.workflowState === 'DRAFT' && m.readinessScore < 60).length).toBeGreaterThanOrEqual(2);
    });
  });

  describe('workflow rules', () => {
    /** An IN_REVIEW item with only `filled` of its 8 readiness slots populated (score = filled / 8). */
    function lowScoreInReview(role: UserRole, filled: number): CatalogueRepositoryService {
      const repo = boot('ADMIN');
      const blank: Record<string, string | string[]>[] = [
        { tags: [] }, { keywords: [] }, { highlights: [] }, { genres: [] },
        { posterUrl: '' }, { backdropUrl: '' }, { longSynopsis: '' }, { shortSynopsis: '' },
      ];
      repo.update('m-006', Object.assign({}, ...blank.slice(0, 8 - filled)));
      TestBed.inject(CurrentUserStore).setRole(role);
      return repo;
    }

    it('requires a note to reject and leaves state untouched without one', () => {
      const repo = boot('SENIOR_EDITOR');
      const logs = repo.auditLogs().length;
      expect(() => repo.transition('m-006', 'DRAFT')).toThrow(WorkflowRuleError);
      expect(() => repo.transition('m-006', 'DRAFT', { note: '   ' })).toThrow(WorkflowRuleError);
      expect(repo.getById('m-006')?.workflowState).toBe('IN_REVIEW');
      expect(repo.auditLogs()).toHaveLength(logs);
    });

    it('persists the reviewer note, from and to on the audit entry', () => {
      const repo = boot('SENIOR_EDITOR');
      repo.transition('m-006', 'DRAFT', { note: '  Synopsis too short  ' });
      expect(repo.auditLogs()[0]).toMatchObject({
        action: 'TRANSITION',
        mediaId: 'm-006',
        actor: 'SENIOR_EDITOR',
        from: 'IN_REVIEW',
        to: 'DRAFT',
        note: 'Synopsis too short',
      });
      expect(repo.auditLogs()[0].overrodeGate).toBeUndefined();
      const stored: unknown = JSON.parse(localStorage.getItem(STORAGE_KEYS.audit) ?? '[]');
      expect(stored).toEqual(expect.arrayContaining([expect.objectContaining({ note: 'Synopsis too short' })]));
    });

    it('denies a reject for an editor with a permission error, not a rule error', () => {
      expect(() => boot('EDITOR').transition('m-006', 'DRAFT', { note: 'x' })).toThrow(PermissionDeniedError);
    });

    it('tags permission errors with the denial reason', () => {
      for (const [role, id, to, denial] of [
        ['EDITOR', 'm-006', 'PUBLISHED', 'ROLE_NOT_ALLOWED'],
        ['ADMIN', 'm-009', 'PUBLISHED', 'INVALID_TRANSITION'],
      ] as const) {
        try {
          boot(role).transition(id, to, { note: 'n' });
          throw new Error('expected a denial');
        } catch (e) {
          expect(e).toBeInstanceOf(PermissionDeniedError);
          expect((e as PermissionDeniedError).denial).toBe(denial);
        }
      }
    });

    it('blocks a senior editor publishing below 60 (4/8 = 50)', () => {
      const repo = lowScoreInReview('SENIOR_EDITOR', 4);
      expect(() => repo.transition('m-006', 'PUBLISHED')).toThrow(WorkflowRuleError);
      expect(() => repo.transition('m-006', 'PUBLISHED', { overrideGate: true, note: 'n' })).toThrow(
        WorkflowRuleError,
      );
      expect(repo.getById('m-006')?.workflowState).toBe('IN_REVIEW');
    });

    it('lets a senior editor publish at the lowest passing score (5/8 = 63)', () => {
      expect(lowScoreInReview('SENIOR_EDITOR', 5).transition('m-006', 'PUBLISHED').workflowState).toBe('PUBLISHED');
    });

    it('blocks an admin below 60 without override, and without a note', () => {
      const repo = lowScoreInReview('ADMIN', 1);
      expect(() => repo.transition('m-006', 'PUBLISHED')).toThrow(WorkflowRuleError);
      expect(() => repo.transition('m-006', 'PUBLISHED', { overrideGate: true, note: ' ' })).toThrow(
        WorkflowRuleError,
      );
    });

    it('lets an admin override the gate, recording the note and overrodeGate', () => {
      const repo = lowScoreInReview('ADMIN', 1);
      repo.transition('m-006', 'PUBLISHED', { overrideGate: true, note: 'Contractual deadline' });
      expect(repo.getById('m-006')?.workflowState).toBe('PUBLISHED');
      expect(repo.auditLogs()[0]).toMatchObject({
        from: 'IN_REVIEW',
        to: 'PUBLISHED',
        note: 'Contractual deadline',
        overrodeGate: true,
      });
    });

    it('carries the denial code on rule errors', () => {
      const repo = lowScoreInReview('SENIOR_EDITOR', 2);
      try {
        repo.transition('m-006', 'PUBLISHED');
        throw new Error('expected a denial');
      } catch (e) {
        expect(e).toBeInstanceOf(WorkflowRuleError);
        expect((e as WorkflowRuleError).denial).toBe('READINESS_TOO_LOW');
      }
    });
  });

  describe('permission denials', () => {
    it('stops an editor editing or deleting non-draft content', () => {
      const repo = boot('EDITOR');
      expect(() => repo.update('m-001', { title: 'x' })).toThrow(PermissionDeniedError);
      expect(() => repo.remove('m-006')).toThrow(PermissionDeniedError);
      expect(repo.getById('m-001')?.title).toBe('Nosferatu');
      expect(repo.mediaItems()).toHaveLength(18);
    });

    it('lets an admin edit published content', () => {
      expect(boot('ADMIN').update('m-001', { title: 'Nosferatu (restored)' }).title).toBe('Nosferatu (restored)');
    });

    it('allows only senior editors and admins to save the home layout', () => {
      const sections = createSeedHomeSections();
      expect(() => boot('EDITOR').saveHomeSections(sections)).toThrow(PermissionDeniedError);
      const repo = boot('ADMIN');
      repo.saveHomeSections(sections.slice(0, 2));
      expect(boot('ADMIN').homeSections()).toHaveLength(2);
    });

    it('rejects a home layout that references unknown media', () => {
      const repo = boot('ADMIN');
      const sections = createSeedHomeSections();
      sections[0].mediaIds.push('ghost');
      expect(() => repo.saveHomeSections(sections)).toThrow(NotFoundError);
      expect(repo.homeSections()[0].mediaIds).not.toContain('ghost');
    });
  });

  describe('resetDemoData', () => {
    it('restores the seed, discarding edits, creations and deletions', () => {
      const repo = boot('ADMIN');
      repo.update('m-001', { title: 'Changed' });
      repo.create({ ...NEW_ITEM });
      repo.remove('m-009');
      repo.resetDemoData();

      expect(repo.mediaItems()).toEqual(createSeedMedia());
      expect(repo.homeSections()).toEqual(createSeedHomeSections());
      expect(repo.auditLogs()[0].action).toBe('RESET');
      expect(repo.auditLogs()).toHaveLength(createSeedAuditLogs().length + 1);
    });

    it('persists the reset across instances', () => {
      const repo = boot('ADMIN');
      repo.remove('m-009');
      repo.resetDemoData();
      expect(boot('EDITOR').mediaItems()).toEqual(createSeedMedia());
    });

    it.each(['EDITOR', 'SENIOR_EDITOR'] as const)('is denied for %s without changing data', (role) => {
      const admin = boot('ADMIN');
      admin.update('m-001', { title: 'Changed' });
      const repo = boot(role);
      expect(() => repo.resetDemoData()).toThrow(PermissionDeniedError);
      expect(repo.getById('m-001')?.title).toBe('Changed');
    });
  });
});
