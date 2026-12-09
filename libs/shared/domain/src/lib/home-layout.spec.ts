import { HomeSection } from './home-section';
import { MediaItem } from './media-item';
import { DEVICE_FRAMES, PREVIEW_DEVICES, reorderSections, validateHomeLayout } from './home-layout';
import { WorkflowState } from './workflow-state';

function rail(id: string, order: number, mediaIds: string[] = [], visible = true): HomeSection {
  return {
    id,
    type: 'CONTENT_RAIL',
    title: id,
    order,
    visible,
    mediaIds,
    config: { cardSize: 'MEDIUM', showProgress: false },
  };
}

function media(id: string, workflowState: WorkflowState): MediaItem {
  return { id, title: `Title ${id}`, workflowState } as MediaItem;
}

describe('reorderSections', () => {
  const list = [rail('a', 0), rail('b', 1), rail('c', 2)];

  it('moves first to last and renumbers order', () => {
    const result = reorderSections(list, 0, 2);
    expect(result.map((s) => s.id)).toEqual(['b', 'c', 'a']);
    expect(result.map((s) => s.order)).toEqual([0, 1, 2]);
  });

  it('moves last to first', () => {
    expect(reorderSections(list, 2, 0).map((s) => s.id)).toEqual(['c', 'a', 'b']);
  });

  it('does not mutate the input', () => {
    reorderSections(list, 0, 2);
    expect(list.map((s) => s.id)).toEqual(['a', 'b', 'c']);
  });

  it.each([
    [1, 1],
    [-1, 1],
    [0, 3],
    [0.5, 1],
    [Number.NaN, 0],
  ])('returns an unchanged copy for from=%s to=%s', (from, to) => {
    const result = reorderSections(list, from, to);
    expect(result).toEqual(list);
    expect(result).not.toBe(list);
  });

  it('handles empty and single-item lists', () => {
    expect(reorderSections([], 0, 0)).toEqual([]);
    expect(reorderSections([rail('a', 0)], 0, 0)).toHaveLength(1);
  });
});

describe('validateHomeLayout', () => {
  const catalogue = [media('p', 'PUBLISHED'), media('d', 'DRAFT'), media('r', 'IN_REVIEW')];

  it('returns no warnings when everything is published', () => {
    expect(validateHomeLayout([rail('a', 0, ['p'])], catalogue)).toEqual([]);
  });

  it('warns for DRAFT and IN_REVIEW items in a visible section', () => {
    const warnings = validateHomeLayout([rail('a', 0, ['p', 'd', 'r'])], catalogue);
    expect(warnings.map((w) => [w.mediaId, w.state, w.reason])).toEqual([
      ['d', 'DRAFT', 'NOT_PUBLISHED'],
      ['r', 'IN_REVIEW', 'NOT_PUBLISHED'],
    ]);
    expect(warnings[0]).toMatchObject({ sectionId: 'a', mediaTitle: 'Title d' });
  });

  it('ignores hidden sections', () => {
    expect(validateHomeLayout([rail('a', 0, ['d'], false)], catalogue)).toEqual([]);
  });

  it('flags media that no longer exists', () => {
    expect(validateHomeLayout([rail('a', 0, ['ghost'])], catalogue)).toEqual([
      expect.objectContaining({ mediaId: 'ghost', reason: 'MISSING', mediaTitle: null, state: null }),
    ]);
  });

  it('handles empty layouts and empty catalogues', () => {
    expect(validateHomeLayout([], catalogue)).toEqual([]);
    expect(validateHomeLayout([rail('a', 0, [])], [])).toEqual([]);
  });
});

describe('DEVICE_FRAMES', () => {
  it('defines the three agreed viewports', () => {
    expect(PREVIEW_DEVICES).toEqual(['SMART_TV', 'WEB_DESKTOP', 'MOBILE_APP']);
    expect(DEVICE_FRAMES.SMART_TV).toMatchObject({ width: 1920, height: 1080 });
    expect(DEVICE_FRAMES.WEB_DESKTOP).toMatchObject({ width: 1440, height: 900 });
    expect(DEVICE_FRAMES.MOBILE_APP).toMatchObject({ width: 390, height: 844 });
  });
});
