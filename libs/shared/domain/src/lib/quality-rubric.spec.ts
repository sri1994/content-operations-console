import { QUALITY_DIMENSIONS } from './ai';
import { QUALITY_WEIGHTS, SEVERITY_PENALTY, qualityIssueId, readinessScoreOf, scoreIssues } from './quality-rubric';

describe('quality rubric', () => {
  it('weights sum to 100 and cover every dimension', () => {
    expect(QUALITY_DIMENSIONS.reduce((n, d) => n + QUALITY_WEIGHTS[d], 0)).toBe(100);
  });

  it('scores 100 overall and per dimension when there are no issues', () => {
    const r = scoreIssues([]);
    expect(r.score).toBe(100);
    expect(r.dimensions.map((d) => d.dimension)).toEqual([...QUALITY_DIMENSIONS]);
    expect(r.dimensions.every((d) => d.score === 100)).toBe(true);
    expect(r.dimensions.map((d) => d.weight)).toEqual([30, 20, 20, 15, 15]);
  });

  it('subtracts the severity penalty inside the issue dimension only', () => {
    const r = scoreIssues([{ dimension: 'SPOILER', severity: 'MEDIUM' }]);
    expect(r.dimensions.find((d) => d.dimension === 'SPOILER')?.score).toBe(100 - SEVERITY_PENALTY.MEDIUM);
    expect(r.dimensions.find((d) => d.dimension === 'COMPLETENESS')?.score).toBe(100);
    expect(r.score).toBe(97); // 100 - 20 * 15%
  });

  it('adds penalties within a dimension and clamps at 0', () => {
    const r = scoreIssues([
      { dimension: 'COMPLETENESS', severity: 'HIGH' },
      { dimension: 'COMPLETENESS', severity: 'HIGH' },
      { dimension: 'COMPLETENESS', severity: 'HIGH' },
    ]);
    expect(r.dimensions[0].score).toBe(0);
    expect(r.score).toBe(70); // the other 70% is intact
  });

  it('weights the dimensions unequally', () => {
    const completeness = scoreIssues([{ dimension: 'COMPLETENESS', severity: 'HIGH' }]).score;
    const similarity = scoreIssues([{ dimension: 'SIMILARITY', severity: 'HIGH' }]).score;
    expect(completeness).toBeLessThan(similarity);
  });

  it('builds stable issue ids', () => {
    expect(qualityIssueId('COPY', 'shortSynopsis', 2)).toBe('copy:shortSynopsis:2');
  });

  describe('readinessScoreOf', () => {
    const full = {
      shortSynopsis: 's',
      longSynopsis: 'l',
      posterUrl: 'p',
      backdropUrl: 'b',
      genres: ['g'],
      tags: ['t'],
      keywords: ['k'],
      highlights: ['h'],
    };
    it('is 100 when all eight slots are filled and 0 when none are', () => {
      expect(readinessScoreOf(full)).toBe(100);
      expect(readinessScoreOf({ ...full, shortSynopsis: '', longSynopsis: ' ', posterUrl: '', backdropUrl: '', genres: [], tags: [], keywords: [], highlights: [] })).toBe(0);
    });
    it('gives each slot an eighth', () => {
      expect(readinessScoreOf({ ...full, tags: [] })).toBe(88);
      expect(readinessScoreOf({ ...full, tags: [], keywords: [] })).toBe(75);
    });
  });
});
