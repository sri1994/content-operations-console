import { AiProviderMode } from './ai-provider-config';
import { MediaItem } from './media-item';
import { MediaType } from './media-type';

export type MetadataFieldValue = string | string[];

export type IssueSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export const AI_TONES = ['neutral', 'dramatic', 'playful', 'family-friendly', 'cinematic'] as const;
/** Voice for generated synopses. */
export type AiTone = (typeof AI_TONES)[number];

/** What the editor already knows about a title before asking for metadata. */
export interface MetadataSeedInput {
  title: string;
  type: MediaType;
  releaseYear?: number;
  durationMinutes?: number;
  /** Free text (existing synopsis, notes) used as extra context. */
  hints?: string;
  /** Defaults to `neutral`. */
  tone?: AiTone;
}

/** A whole-record metadata proposal. Applying it is always the editor's decision. */
export interface AiMetadataSuggestion {
  shortSynopsis: string;
  longSynopsis: string;
  genres: string[];
  subgenres: string[];
  tags: string[];
  keywords: string[];
  highlights: string[];
  ageRating: string;
  rationale: string;
  /** 0-1. */
  confidence: number;
  /** Which provider produced this, so the UI can tell a live result from a fallback. */
  source?: AiProviderMode;
}

export const QUALITY_DIMENSIONS = ['COMPLETENESS', 'COPY', 'CONSISTENCY', 'SPOILER', 'SIMILARITY'] as const;
export type QualityDimension = (typeof QUALITY_DIMENSIONS)[number];

export interface QualityIssue {
  /** Unique within a report; recommended fixes point back to it. */
  id: string;
  dimension: QualityDimension;
  field: keyof MediaItem;
  severity: IssueSeverity;
  /** Short label. */
  message: string;
  /** Plain English: what is wrong and why it matters. */
  explanation: string;
}

export interface RecommendedFix {
  issueId: string;
  field: keyof MediaItem;
  action: string;
  /** Absent means the fix needs a human (manual review only). */
  suggestedValue?: MetadataFieldValue;
}

export interface DimensionScore {
  dimension: QualityDimension;
  /** 0-100. */
  score: number;
  /** Share of the overall score, in percent. */
  weight: number;
}

/** Advisory only: separate from the stored `readinessScore` that gates the workflow. */
export interface AiQualityReport {
  mediaId: string;
  /** 0-100, the weighted average of `dimensions`. */
  score: number;
  dimensions: DimensionScore[];
  issues: QualityIssue[];
  recommendedFixes: RecommendedFix[];
  /** Which provider produced this, so the UI can tell a live result from a fallback. */
  source?: AiProviderMode;
}

/**
 * The single AI contract features depend on. Implementations (local heuristics,
 * live LLM) are interchangeable and bound through DI.
 */
export interface AiOperationsPort {
  generateMetadata(input: MetadataSeedInput): Promise<AiMetadataSuggestion>;
  /** `corpus` is the rest of the catalogue, used for similarity checks. */
  evaluateQuality(item: MediaItem, corpus: MediaItem[]): Promise<AiQualityReport>;
}
