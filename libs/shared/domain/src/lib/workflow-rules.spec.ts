import { AuditLogEntry } from './audit-log';
import { USER_ROLES, UserRole } from './user-role';
import { WORKFLOW_STATES, WorkflowState } from './workflow-state';
import {
  READINESS_THRESHOLD,
  TransitionDenial,
  evaluateTransition,
  transitionHistory,
  workflowActionsFor,
} from './workflow-rules';

type Expected = 'ok' | TransitionDenial;

/** Role x from x to, with a healthy score (80) and a valid note, so only role/transition rules apply. */
const MATRIX: readonly (readonly [UserRole, WorkflowState, WorkflowState, Expected])[] = [
  ...USER_ROLES.flatMap((role) =>
    WORKFLOW_STATES.flatMap((from) =>
      WORKFLOW_STATES.map((to): readonly [UserRole, WorkflowState, WorkflowState, Expected] => {
        const exists =
          (from === 'DRAFT' && to === 'IN_REVIEW') ||
          (from === 'IN_REVIEW' && (to === 'PUBLISHED' || to === 'DRAFT')) ||
          (from === 'PUBLISHED' && to === 'DRAFT');
        if (!exists) return [role, from, to, 'INVALID_TRANSITION'];
        const submit = from === 'DRAFT';
        return [role, from, to, submit || role !== 'EDITOR' ? 'ok' : 'ROLE_NOT_ALLOWED'];
      }),
    ),
  ),
];

describe('evaluateTransition', () => {
  it('covers every role x from x to permutation', () => {
    expect(MATRIX).toHaveLength(27);
  });

  it.each(MATRIX)('%s: %s -> %s = %s', (role, from, to, expected) => {
    const result = evaluateTransition({ role, from, to, readinessScore: 80, note: 'ok' });
    if (expected === 'ok') expect(result).toEqual({ ok: true, overrodeGate: false });
    else expect(result).toEqual({ ok: false, denial: expected });
  });

  describe('reject note', () => {
    it.each([undefined, null, '', '   ', '\n\t'])('requires a non-blank note (%p)', (note) => {
      expect(
        evaluateTransition({ role: 'SENIOR_EDITOR', from: 'IN_REVIEW', to: 'DRAFT', readinessScore: 80, note }),
      ).toEqual({ ok: false, denial: 'NOTE_REQUIRED' });
    });

    it('accepts a real note', () => {
      expect(
        evaluateTransition({ role: 'ADMIN', from: 'IN_REVIEW', to: 'DRAFT', readinessScore: 10, note: 'Fix synopsis' }),
      ).toEqual({ ok: true, overrodeGate: false });
    });

    it('checks the role before the note', () => {
      expect(
        evaluateTransition({ role: 'EDITOR', from: 'IN_REVIEW', to: 'DRAFT', readinessScore: 80 }),
      ).toEqual({ ok: false, denial: 'ROLE_NOT_ALLOWED' });
    });

    it('does not need a note to revert published content or submit', () => {
      expect(evaluateTransition({ role: 'ADMIN', from: 'PUBLISHED', to: 'DRAFT', readinessScore: 90 }).ok).toBe(true);
      expect(evaluateTransition({ role: 'EDITOR', from: 'DRAFT', to: 'IN_REVIEW', readinessScore: 5 }).ok).toBe(true);
    });
  });

  describe('quality gate', () => {
    const publish = (role: UserRole, score: number, extra: { note?: string; overrideGate?: boolean } = {}) =>
      evaluateTransition({ role, from: 'IN_REVIEW', to: 'PUBLISHED', readinessScore: score, ...extra });

    it('uses a threshold of 60', () => {
      expect(READINESS_THRESHOLD).toBe(60);
    });

    it.each([
      [59, false],
      [60, true],
      [61, true],
    ])('senior editor publishing at score %d allowed=%s', (score, allowed) => {
      expect(publish('SENIOR_EDITOR', score).ok).toBe(allowed);
    });

    it('blocks a senior editor below threshold even if they pass overrideGate', () => {
      expect(publish('SENIOR_EDITOR', 59, { overrideGate: true, note: 'please' })).toEqual({
        ok: false,
        denial: 'READINESS_TOO_LOW',
      });
    });

    it('blocks an admin below threshold without the override flag', () => {
      expect(publish('ADMIN', 0, { note: 'n' })).toEqual({ ok: false, denial: 'READINESS_TOO_LOW' });
    });

    it.each([undefined, '', '  '])('requires a non-blank note to override (%p)', (note) => {
      expect(publish('ADMIN', 59, { overrideGate: true, note })).toEqual({ ok: false, denial: 'NOTE_REQUIRED' });
    });

    it('lets an admin override with a note and flags it', () => {
      expect(publish('ADMIN', 59, { overrideGate: true, note: 'Launch deadline' })).toEqual({
        ok: true,
        overrodeGate: true,
      });
    });

    it('does not flag an override when the score already passes', () => {
      expect(publish('ADMIN', 60, { overrideGate: true })).toEqual({ ok: true, overrodeGate: false });
    });

    it('treats NaN readiness as below the threshold', () => {
      expect(publish('SENIOR_EDITOR', Number.NaN)).toEqual({ ok: false, denial: 'READINESS_TOO_LOW' });
    });

    it('does not gate non-publishing transitions', () => {
      expect(evaluateTransition({ role: 'EDITOR', from: 'DRAFT', to: 'IN_REVIEW', readinessScore: 0 }).ok).toBe(true);
    });
  });
});

describe('workflowActionsFor', () => {
  const actions = (role: UserRole, from: WorkflowState, score = 80) =>
    workflowActionsFor(role, from, score).map((a) => a.action);

  it.each([
    ['EDITOR', 'DRAFT', ['SUBMIT']],
    ['EDITOR', 'IN_REVIEW', []],
    ['EDITOR', 'PUBLISHED', []],
    ['SENIOR_EDITOR', 'DRAFT', ['SUBMIT']],
    ['SENIOR_EDITOR', 'IN_REVIEW', ['APPROVE', 'REJECT']],
    ['SENIOR_EDITOR', 'PUBLISHED', ['REVERT']],
    ['ADMIN', 'DRAFT', ['SUBMIT']],
    ['ADMIN', 'IN_REVIEW', ['APPROVE', 'REJECT']],
    ['ADMIN', 'PUBLISHED', ['REVERT']],
  ] as const)('%s in %s may %j', (role, from, expected) => {
    expect(actions(role, from)).toEqual(expected);
  });

  it('marks reject as requiring a note', () => {
    const reject = workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 90).find((a) => a.action === 'REJECT');
    expect(reject).toMatchObject({ to: 'DRAFT', requiresNote: true, overrideGate: false, blockedReason: null });
  });

  it('blocks approve for a senior editor below threshold with a reason', () => {
    const approve = workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 59).find((a) => a.action === 'APPROVE');
    expect(approve?.blockedReason).toContain('59');
    expect(approve?.overrideGate).toBe(false);
  });

  it('offers an admin an override approve below threshold', () => {
    const approve = workflowActionsFor('ADMIN', 'IN_REVIEW', 59).find((a) => a.action === 'APPROVE');
    expect(approve).toMatchObject({ overrideGate: true, requiresNote: true, blockedReason: null });
    expect(approve?.label).toContain('override');
  });

  it('leaves approve unblocked at the threshold', () => {
    const approve = workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 60).find((a) => a.action === 'APPROVE');
    expect(approve?.blockedReason).toBeNull();
  });
});

describe('transitionHistory', () => {
  const entry = (id: string, at: string, mediaId: string, action: AuditLogEntry['action'] = 'TRANSITION'): AuditLogEntry => ({
    id,
    at,
    actor: 'ADMIN',
    action,
    mediaId,
    summary: id,
  });

  it('returns an empty list for no logs', () => {
    expect(transitionHistory([], 'm1')).toEqual([]);
  });

  it('keeps only transitions for the media item, oldest first', () => {
    const logs = [
      entry('b', '2026-02-01T00:00:00Z', 'm1'),
      entry('x', '2026-01-15T00:00:00Z', 'm1', 'UPDATE'),
      entry('other', '2026-01-20T00:00:00Z', 'm2'),
      entry('a', '2026-01-01T00:00:00Z', 'm1'),
    ];
    expect(transitionHistory(logs, 'm1').map((e) => e.id)).toEqual(['a', 'b']);
  });

  it('does not mutate its input', () => {
    const logs = [entry('b', '2026-02-01T00:00:00Z', 'm1'), entry('a', '2026-01-01T00:00:00Z', 'm1')];
    transitionHistory(logs, 'm1');
    expect(logs.map((e) => e.id)).toEqual(['b', 'a']);
  });
});
