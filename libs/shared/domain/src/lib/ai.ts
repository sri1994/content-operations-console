import { MediaItem } from './media-item';

export type MetadataFieldValue = string | string[];

export type IssueSeverity = 'LOW' | 'MEDIUM' | 'HIGH';

export interface AiMetadataSuggestion {
  mediaId: string;
  field: keyof MediaItem;
  currentValue: MetadataFieldValue | null;
  suggestedValue: MetadataFieldValue;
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
