import { MediaItem } from './media-item';
import { MediaType } from './media-type';

export type MetadataFieldValue = string | string[];

export type IssueSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

/** What the editor already knows about a title before asking for metadata. */
export interface MetadataSeedInput {
  title: string;
  type: MediaType;
  releaseYear?: number;
  durationMinutes?: number;
  /** Free text (existing synopsis, notes) used as extra context. */
  hints?: string;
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
}

export interface QualityIssue {
  field: keyof MediaItem;
  severity: IssueSeverity;
  message: string;
}

export interface RecommendedFix {
  field: keyof MediaItem;
  action: string;
  suggestedValue?: MetadataFieldValue;
}

export interface AiQualityReport {
  mediaId: string;
  /** 0-100. */
  score: number;
  issues: QualityIssue[];
  recommendedFixes: RecommendedFix[];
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
