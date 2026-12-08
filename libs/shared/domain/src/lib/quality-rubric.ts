import { IssueSeverity, QualityDimension, QualityIssue, DimensionScore, QUALITY_DIMENSIONS } from './ai';
import { MediaItem } from './media-item';

/** Share of the overall quality score. Sums to 100. */
export const QUALITY_WEIGHTS: Readonly<Record<QualityDimension, number>> = {
  COMPLETENESS: 30,
  COPY: 20,
  CONSISTENCY: 20,
  SPOILER: 15,
  SIMILARITY: 15,
};

/** Points taken off a dimension (out of 100) for each issue of that severity. */
export const SEVERITY_PENALTY: Readonly<Record<IssueSeverity, number>> = { HIGH: 40, MEDIUM: 20, LOW: 10 };

export const QUALITY_DIMENSION_LABELS: Readonly<Record<QualityDimension, string>> = {
  COMPLETENESS: 'Completeness',
  COPY: 'Copy quality',
  CONSISTENCY: 'Consistency',
  SPOILER: 'Spoilers',
  SIMILARITY: 'Similarity',
};

export interface QualityScore {
  /** Weighted average of the dimensions, 0-100. */
  score: number;
  dimensions: DimensionScore[];
}

/**
 * The one scoring rule for both providers. A dimension starts at 100 and loses the severity
 * penalty for each of its issues (never below 0). The overall score is the weighted average.
 * A live model only proposes issues, so it cannot choose its own score.
 */
export function scoreIssues(issues: readonly Pick<QualityIssue, 'dimension' | 'severity'>[]): QualityScore {
  const dimensions = QUALITY_DIMENSIONS.map((dimension): DimensionScore => {
    const penalty = issues
      .filter((i) => i.dimension === dimension)
      .reduce((sum, i) => sum + SEVERITY_PENALTY[i.severity], 0);
    return { dimension, score: Math.max(0, 100 - penalty), weight: QUALITY_WEIGHTS[dimension] };
  });
  const score = dimensions.reduce((sum, d) => sum + (d.score * d.weight) / 100, 0);
  return { score: Math.round(score), dimensions };
}

export const qualityIssueId = (dimension: QualityDimension, field: string, n: number): string =>
  `${dimension.toLowerCase()}:${field}:${n}`;

/**
 * Stored metadata completeness (0-100): eight slots, each worth an eighth. This is the value
 * the workflow readiness gate reads, and it is separate from the advisory AI quality score.
 */
export function readinessScoreOf(
  item: Pick<MediaItem, 'shortSynopsis' | 'longSynopsis' | 'posterUrl' | 'backdropUrl' | 'genres' | 'tags' | 'keywords' | 'highlights'>,
): number {
  const text = [item.shortSynopsis, item.longSynopsis, item.posterUrl, item.backdropUrl].filter((s) => (s ?? '').trim() !== '').length;
  const lists = [item.genres, item.tags, item.keywords, item.highlights].filter((l) => Array.isArray(l) && l.length > 0).length;
  return Math.round(((text + lists) / 8) * 100);
}
