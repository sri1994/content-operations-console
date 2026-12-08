import { TestBed } from '@angular/core/testing';
import { CatalogueRepositoryService, CurrentUserStore } from '@ops/shared/data-access';
import {
  MediaItem,
  USER_ROLES,
  UserRole,
  WORKFLOW_STATES,
  WorkflowActionOption,
  WorkflowState,
} from '@ops/shared/domain';
import { WorkflowEngineService } from './workflow-engine.service';

function boot(role: UserRole): { engine: WorkflowEngineService; repo: CatalogueRepositoryService } {
  TestBed.resetTestingModule();
  TestBed.inject(CurrentUserStore).setRole(role);
  return { engine: TestBed.inject(WorkflowEngineService), repo: TestBed.inject(CatalogueRepositoryService) };
}

function pick(repo: CatalogueRepositoryService, state: WorkflowState, minScore = 60): MediaItem {
  const item = repo.mediaItems().find((m) => m.workflowState === state && m.readinessScore >= minScore);
  if (!item) throw new Error(`seed has no ${state} item with score >= ${minScore}`);
  return item;
}

const option = (to: WorkflowState, over: Partial<WorkflowActionOption> = {}): WorkflowActionOption => ({
  action: 'SUBMIT',
  to,
  label: to,
  requiresNote: false,
  overrideGate: false,
  blockedReason: null,
  ...over,
});

/** Expected outcome of role performing from -> to on a healthy item with a note supplied. */
function expected(role: UserRole, from: WorkflowState, to: WorkflowState): 'ok' | 'ROLE_NOT_ALLOWED' | 'INVALID_TRANSITION' {
  const exists =
    (from === 'DRAFT' && to === 'IN_REVIEW') ||
    (from === 'IN_REVIEW' && (to === 'PUBLISHED' || to === 'DRAFT')) ||
    (from === 'PUBLISHED' && to === 'DRAFT');
  if (!exists) return 'INVALID_TRANSITION';
  return from === 'DRAFT' || role !== 'EDITOR' ? 'ok' : 'ROLE_NOT_ALLOWED';
}

describe('WorkflowEngineService', () => {
  beforeEach(() => localStorage.clear());

  describe('Role x State x target transition matrix (service-layer enforcement)', () => {
    const cases = USER_ROLES.flatMap((role) =>
      WORKFLOW_STATES.flatMap((from) => WORKFLOW_STATES.map((to) => [role, from, to] as const)),
    );

    it.each(cases)('%s: %s -> %s', (role, from, to) => {
      const { engine, repo } = boot(role);
      const item = pick(repo, from);
      const outcome = engine.perform(item.id, option(to), 'Reviewed');
      const want = expected(role, from, to);
      if (want === 'ok') {
        expect(outcome.ok).toBe(true);
        expect(repo.getById(item.id)?.workflowState).toBe(to);
      } else {
        expect(outcome).toMatchObject({ ok: false, denial: want });
        expect(repo.getById(item.id)?.workflowState).toBe(from);
      }
    });
  });

  describe('actionsFor', () => {
    it.each([
      ['EDITOR', 'DRAFT', ['SUBMIT']],
      ['EDITOR', 'IN_REVIEW', []],
      ['EDITOR', 'PUBLISHED', []],
      ['SENIOR_EDITOR', 'IN_REVIEW', ['APPROVE', 'REJECT']],
      ['ADMIN', 'PUBLISHED', ['REVERT']],
    ] as const)('%s on %s sees %j', (role, state, actions) => {
      const { engine, repo } = boot(role);
      expect(engine.actionsFor(pick(repo, state)).map((a) => a.action)).toEqual(actions);
    });

    it('follows the active role when it changes', () => {
      const { engine, repo } = boot('EDITOR');
      const item = pick(repo, 'IN_REVIEW');
      expect(engine.actionsFor(item)).toHaveLength(0);
      TestBed.inject(CurrentUserStore).setRole('SENIOR_EDITOR');
      expect(engine.actionsFor(item)).toHaveLength(2);
    });
  });

  describe('perform: reject note', () => {
    it.each([undefined, '', '   '])('refuses a reject with note %p and changes nothing', (note) => {
      const { engine, repo } = boot('SENIOR_EDITOR');
      const item = pick(repo, 'IN_REVIEW');
      const logs = repo.auditLogs().length;
      expect(engine.perform(item.id, option('DRAFT', { action: 'REJECT', requiresNote: true }), note)).toMatchObject({
        ok: false,
        denial: 'NOTE_REQUIRED',
      });
      expect(repo.getById(item.id)?.workflowState).toBe('IN_REVIEW');
      expect(repo.auditLogs()).toHaveLength(logs);
    });

    it('rejects with a note and records it in the history', () => {
      const { engine, repo } = boot('SENIOR_EDITOR');
      const item = pick(repo, 'IN_REVIEW');
      engine.perform(item.id, option('DRAFT', { action: 'REJECT', requiresNote: true }), 'Fix poster');
      const history = engine.historyFor(item.id);
      expect(history[history.length - 1]).toMatchObject({ from: 'IN_REVIEW', to: 'DRAFT', note: 'Fix poster' });
    });
  });

  describe('perform: quality gate', () => {
    /** Blanks fields so only `filled` of the 8 readiness slots remain (score = filled / 8). */
    function lowScoreInReview(role: UserRole, filled: number) {
      const ctx = boot('ADMIN');
      const item = pick(ctx.repo, 'IN_REVIEW');
      const blank = [
        { tags: [] }, { keywords: [] }, { highlights: [] }, { genres: [] },
        { posterUrl: '' }, { backdropUrl: '' }, { longSynopsis: '' }, { shortSynopsis: '' },
      ];
      ctx.repo.update(item.id, Object.assign({}, ...blank.slice(0, 8 - filled)));
      TestBed.inject(CurrentUserStore).setRole(role);
      return { ...ctx, id: item.id };
    }
    const approve = (over: Partial<WorkflowActionOption> = {}) => option('PUBLISHED', { action: 'APPROVE', ...over });

    it.each([
      [4, false],
      [5, true],
      [6, true],
    ])('senior editor with %d/8 slots filled publishes=%s', (filled, ok) => {
      const { engine, id } = lowScoreInReview('SENIOR_EDITOR', filled);
      expect(engine.perform(id, approve()).ok).toBe(ok);
    });

    it('reports READINESS_TOO_LOW for a senior editor, even forcing override', () => {
      const { engine, id } = lowScoreInReview('SENIOR_EDITOR', 2);
      expect(engine.perform(id, approve({ overrideGate: true, requiresNote: true }), 'please')).toMatchObject({
        ok: false,
        denial: 'READINESS_TOO_LOW',
      });
    });

    it('lets an admin override with a note, flagged in the history', () => {
      const { engine, id } = lowScoreInReview('ADMIN', 2);
      expect(engine.perform(id, approve({ overrideGate: true, requiresNote: true }), 'Deadline').ok).toBe(true);
      const last = engine.historyFor(id).at(-1);
      expect(last).toMatchObject({ to: 'PUBLISHED', note: 'Deadline', overrodeGate: true });
    });

    it('requires a note for an admin override', () => {
      const { engine, id } = lowScoreInReview('ADMIN', 2);
      expect(engine.perform(id, approve({ overrideGate: true }), ' ')).toMatchObject({ ok: false, denial: 'NOTE_REQUIRED' });
    });

    it('refuses an admin below 60 who did not request the override', () => {
      const { engine, id } = lowScoreInReview('ADMIN', 2);
      expect(engine.perform(id, approve(), 'note')).toMatchObject({ ok: false, denial: 'READINESS_TOO_LOW' });
    });
  });

  describe('edge cases', () => {
    it('returns NOT_FOUND for an unknown item', () => {
      const { engine } = boot('ADMIN');
      expect(engine.perform('nope', option('IN_REVIEW'))).toMatchObject({ ok: false, denial: 'NOT_FOUND' });
    });

    it('returns an empty history for an item without transitions', () => {
      const { engine } = boot('ADMIN');
      expect(engine.historyFor('does-not-exist')).toEqual([]);
    });

    it('persists the state change to localStorage', () => {
      const { engine, repo } = boot('EDITOR');
      const item = pick(repo, 'DRAFT');
      engine.perform(item.id, option('IN_REVIEW'));
      const stored = Object.values(localStorage).join('');
      expect(stored).toContain(item.id);
      expect(boot('EDITOR').repo.getById(item.id)?.workflowState).toBe('IN_REVIEW');
    });

    it('updates the items signal after a transition', () => {
      const { engine, repo } = boot('EDITOR');
      const item = pick(repo, 'DRAFT');
      engine.perform(item.id, option('IN_REVIEW'));
      expect(engine.items().find((m) => m.id === item.id)?.workflowState).toBe('IN_REVIEW');
    });
  });
});
