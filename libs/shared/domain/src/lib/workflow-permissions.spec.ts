import { USER_ROLES, UserRole } from './user-role';
import { WORKFLOW_STATES, WorkflowState } from './workflow-state';
import {
  allowedTransitions,
  canEditMedia,
  canManageHomeLayout,
  canResetDemoData,
  canTransition,
} from './workflow-permissions';

describe('workflow-permissions', () => {
  describe('canTransition', () => {
    it('lets every role submit a draft for review', () => {
      for (const role of USER_ROLES) {
        expect(canTransition(role, 'DRAFT', 'IN_REVIEW')).toBe(true);
      }
    });

    it('only lets senior editors and admins publish from review', () => {
      expect(canTransition('EDITOR', 'IN_REVIEW', 'PUBLISHED')).toBe(false);
      expect(canTransition('SENIOR_EDITOR', 'IN_REVIEW', 'PUBLISHED')).toBe(
        true,
      );
      expect(canTransition('ADMIN', 'IN_REVIEW', 'PUBLISHED')).toBe(true);
    });

    it('only lets senior editors and admins send review or published content back to draft', () => {
      for (const from of ['IN_REVIEW', 'PUBLISHED'] as const) {
        expect(canTransition('EDITOR', from, 'DRAFT')).toBe(false);
        expect(canTransition('SENIOR_EDITOR', from, 'DRAFT')).toBe(true);
        expect(canTransition('ADMIN', from, 'DRAFT')).toBe(true);
      }
    });

    it('rejects skipping review (DRAFT -> PUBLISHED) for every role', () => {
      for (const role of USER_ROLES) {
        expect(canTransition(role, 'DRAFT', 'PUBLISHED')).toBe(false);
      }
    });

    it('rejects transitions to the same state', () => {
      for (const role of USER_ROLES) {
        for (const state of WORKFLOW_STATES) {
          expect(canTransition(role, state, state)).toBe(false);
        }
      }
    });

    it('rejects PUBLISHED -> IN_REVIEW for every role', () => {
      for (const role of USER_ROLES) {
        expect(canTransition(role, 'PUBLISHED', 'IN_REVIEW')).toBe(false);
      }
    });
  });

  describe('allowedTransitions', () => {
    const cases: [UserRole, WorkflowState, WorkflowState[]][] = [
      ['EDITOR', 'DRAFT', ['IN_REVIEW']],
      ['EDITOR', 'IN_REVIEW', []],
      ['EDITOR', 'PUBLISHED', []],
      ['SENIOR_EDITOR', 'DRAFT', ['IN_REVIEW']],
      ['SENIOR_EDITOR', 'IN_REVIEW', ['PUBLISHED', 'DRAFT']],
      ['SENIOR_EDITOR', 'PUBLISHED', ['DRAFT']],
      ['ADMIN', 'IN_REVIEW', ['PUBLISHED', 'DRAFT']],
    ];

    it.each(cases)('%s from %s -> %j', (role, from, expected) => {
      expect(allowedTransitions(role, from).sort()).toEqual(
        [...expected].sort(),
      );
    });

    it('is consistent with canTransition', () => {
      for (const role of USER_ROLES) {
        for (const from of WORKFLOW_STATES) {
          for (const to of WORKFLOW_STATES) {
            expect(allowedTransitions(role, from).includes(to)).toBe(
              canTransition(role, from, to),
            );
          }
        }
      }
    });
  });

  describe('canEditMedia', () => {
    it('limits editors to drafts', () => {
      expect(canEditMedia('EDITOR', 'DRAFT')).toBe(true);
      expect(canEditMedia('EDITOR', 'IN_REVIEW')).toBe(false);
      expect(canEditMedia('EDITOR', 'PUBLISHED')).toBe(false);
    });

    it('lets senior editors edit drafts and content in review, but not published', () => {
      expect(canEditMedia('SENIOR_EDITOR', 'DRAFT')).toBe(true);
      expect(canEditMedia('SENIOR_EDITOR', 'IN_REVIEW')).toBe(true);
      expect(canEditMedia('SENIOR_EDITOR', 'PUBLISHED')).toBe(false);
    });

    it('lets admins edit in every state', () => {
      for (const state of WORKFLOW_STATES) {
        expect(canEditMedia('ADMIN', state)).toBe(true);
      }
    });
  });

  describe('canManageHomeLayout', () => {
    it('is limited to senior editors and admins', () => {
      expect(canManageHomeLayout('EDITOR')).toBe(false);
      expect(canManageHomeLayout('SENIOR_EDITOR')).toBe(true);
      expect(canManageHomeLayout('ADMIN')).toBe(true);
    });
  });

  describe('canResetDemoData', () => {
    it('is admin only', () => {
      expect(canResetDemoData('EDITOR')).toBe(false);
      expect(canResetDemoData('SENIOR_EDITOR')).toBe(false);
      expect(canResetDemoData('ADMIN')).toBe(true);
    });
  });
});
