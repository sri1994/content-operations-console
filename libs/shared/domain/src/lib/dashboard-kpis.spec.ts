import { HomeSection } from './home-section';
import { MediaItem } from './media-item';
import { computeDashboardKpis } from './dashboard-kpis';
import { WorkflowState } from './workflow-state';

const media = (id: string, workflowState: WorkflowState, readinessScore: number): MediaItem =>
  ({ id, workflowState, readinessScore }) as MediaItem;

const section = (id: string, type: HomeSection['type'], visible = true): HomeSection =>
  ({ id, type, visible, order: 0, title: id, mediaIds: [], config: {} }) as unknown as HomeSection;

describe('computeDashboardKpis', () => {
  it('returns zeros and a null average for an empty catalogue', () => {
    const k = computeDashboardKpis([], [], 'mock');
    expect(k).toEqual({
      totalTitles: 0,
      byState: { DRAFT: 0, IN_REVIEW: 0, PUBLISHED: 0 },
      averageReadiness: null,
      activeRails: 0,
      aiMode: 'mock',
    });
  });

  it('counts titles per workflow state', () => {
    const k = computeDashboardKpis(
      [media('a', 'DRAFT', 10), media('b', 'DRAFT', 20), media('c', 'IN_REVIEW', 30), media('d', 'PUBLISHED', 40)],
      [],
      'byok',
    );
    expect(k.totalTitles).toBe(4);
    expect(k.byState).toEqual({ DRAFT: 2, IN_REVIEW: 1, PUBLISHED: 1 });
    expect(k.aiMode).toBe('byok');
  });

  it('rounds the average readiness half up', () => {
    expect(computeDashboardKpis([media('a', 'DRAFT', 80), media('b', 'DRAFT', 85)], [], 'mock').averageReadiness).toBe(83);
  });

  it('ignores non-finite readiness scores', () => {
    const k = computeDashboardKpis([media('a', 'DRAFT', NaN), media('b', 'DRAFT', 60)], [], 'mock');
    expect(k.averageReadiness).toBe(60);
    expect(computeDashboardKpis([media('a', 'DRAFT', NaN)], [], 'mock').averageReadiness).toBeNull();
  });

  it('counts only visible content rails as active', () => {
    const k = computeDashboardKpis(
      [],
      [section('r1', 'CONTENT_RAIL'), section('r2', 'CONTENT_RAIL', false), section('g', 'GRID'), section('h', 'HERO_BANNER')],
      'mock',
    );
    expect(k.activeRails).toBe(1);
  });
});
