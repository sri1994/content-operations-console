import { Observable } from 'rxjs';
import {
  AiMetadataSuggestion,
  AiQualityReport,
  MediaItem,
} from '@ops/shared/domain';

/**
 * Injection token and contract for AI features. Feature code depends on this
 * only; bind a real LLM adapter or a deterministic local heuristic adapter in
 * `app.config.ts` via `{ provide: AiProvider, useClass: ... }`.
 */
export abstract class AiProvider {
  abstract suggestMetadata(item: MediaItem): Observable<AiMetadataSuggestion[]>;
  abstract assessQuality(item: MediaItem): Observable<AiQualityReport>;
}
