import { MediaType } from './media-type';
import { Season } from './season';
import { WorkflowState } from './workflow-state';

export interface MediaItem {
  id: string;
  type: MediaType;
  title: string;
  shortSynopsis: string;
  longSynopsis: string;
  genres: string[];
  subgenres: string[];
  tags: string[];
  keywords: string[];
  highlights: string[];
  ageRating: string;
  releaseYear: number;
  durationMinutes: number;
  posterUrl: string;
  backdropUrl: string;
  workflowState: WorkflowState;
  /** Metadata completeness, 0-100. */
  readinessScore: number;
  /** ISO 8601 timestamp. */
  updatedAt: string;
  /** Only meaningful when `type` is `'SERIES'`. */
  seasons?: Season[];
}
