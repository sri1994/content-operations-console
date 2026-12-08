import { Injectable } from '@angular/core';
import {
  AiMetadataSuggestion,
  AiOperationsPort,
  AiTone,
  AiQualityReport,
  IssueSeverity,
  MediaItem,
  MetadataSeedInput,
  QualityIssue,
  RecommendedFix,
} from '@ops/shared/domain';
import {
  AGE_RATING_ORDER,
  FAMILY_GENRES,
  SPOILER_PATTERN,
  detectGenres,
  expectedMinRating,
  hashString,
  jaccard,
  profileOrFallback,
  ratingIndex,
  tokenSet,
  FALLBACK_GENRE,
} from './heuristics';

/** Description similarity at or above this is flagged. */
export const SIMILARITY_THRESHOLD = 0.6;
/** Similarity at or above this is a HIGH severity near-duplicate. */
export const NEAR_DUPLICATE_THRESHOLD = 0.8;
/** Descriptions with fewer distinct words than this are too short to compare reliably. */
const MIN_SIMILARITY_TOKENS = 5;

const SEVERITY_WEIGHT: Readonly<Record<IssueSeverity, number>> = { HIGH: 20, MEDIUM: 10, LOW: 5 };

/** Closing line per tone. `neutral` adds nothing, so untoned output is unchanged. */
const TONE_CLOSERS: Readonly<Record<AiTone, string>> = {
  neutral: '',
  dramatic: 'Every choice carries weight, and nothing stays buried for long.',
  playful: 'It never takes itself too seriously, and that is half the fun.',
  'family-friendly': 'A good pick for watching together.',
  cinematic: 'Rich in atmosphere, it is made to be seen on the biggest screen available.',
};

const blank = (v: unknown): boolean => typeof v !== 'string' || v.trim() === '';
const emptyList = (v: unknown): boolean => !Array.isArray(v) || v.length === 0;
const unique = (values: readonly string[]): string[] => [...new Set(values)];
const sentence = (s: string): string => (/[.!?]$/.test(s) ? s : `${s}.`);

/**
 * Deterministic, zero-network heuristic engine. The same input always yields the same output,
 * so it doubles as the offline default and the graceful fallback for the live provider.
 */
@Injectable({ providedIn: 'root' })
export class MockAiOperationsProvider implements AiOperationsPort {
  generateMetadata(input: MetadataSeedInput): Promise<AiMetadataSuggestion> {
    return Promise.resolve(this.build(input));
  }

  evaluateQuality(item: MediaItem, corpus: MediaItem[]): Promise<AiQualityReport> {
    const issues: QualityIssue[] = [
      ...this.missingFields(item),
      ...this.genreMismatch(item),
      ...this.ratingMismatch(item),
      ...this.spoilers(item),
      ...this.similarity(item, corpus),
    ];
    const penalty = issues.reduce((sum, i) => sum + SEVERITY_WEIGHT[i.severity], 0);
    return Promise.resolve({
      mediaId: item.id,
      score: Math.max(0, 100 - penalty),
      issues,
      recommendedFixes: this.fixes(item, issues),
    });
  }

  private build(input: MetadataSeedInput): AiMetadataSuggestion {
    const title = (typeof input.title === 'string' ? input.title.trim() : '') || 'Untitled';
    const hints = input.hints?.trim() ?? '';
    const matches = detectGenres(`${title} ${hints}`);
    const genres = matches.length > 0 ? matches.slice(0, 2).map((m) => m.genre) : [FALLBACK_GENRE];
    const [primary, secondary] = genres.map(profileOrFallback);

    const noun = input.type === 'SERIES' ? 'series' : 'film';
    const year = input.releaseYear;
    const era = year && year > 0 ? `${Math.floor(year / 10) * 10}s` : 'classic';
    const g1 = primary.genre.toLowerCase();

    const shortTemplates = [
      `${title} is a ${era} ${g1} ${noun} about ${primary.focus}.`,
      `${title}: ${primary.focus}, in a ${era} ${g1} ${noun}.`,
      `In ${title}, ${primary.focus}.`,
    ];
    const short = shortTemplates[hashString(title) % shortTemplates.length];
    const lead = hints ? sentence(hints.split(/(?<=[.!?])\s/)[0].slice(0, 160)) : '';
    const blend = secondary ? `${primary.genre} with ${secondary.genre}` : primary.genre;
    const length =
      input.type === 'SERIES'
        ? 'Told across multiple seasons, it rewards viewers who follow from the first episode.'
        : input.durationMinutes && input.durationMinutes > 0
          ? `Running ${Math.round(input.durationMinutes)} minutes, it is paced for a single sitting.`
          : 'It is paced for a single sitting.';
    const closer = TONE_CLOSERS[input.tone ?? 'neutral'] ?? '';
    const long = [short, lead, `A blend of ${blend} that leans on ${primary.keywords[0]} and ${primary.keywords[1]}.`, length, closer]
      .filter(Boolean)
      .join(' ');

    const cueWords = matches.flatMap((m) => m.matched);
    const hits = matches.reduce((n, m) => n + m.hits, 0);

    return {
      shortSynopsis: short.slice(0, 300),
      longSynopsis: long,
      genres,
      subgenres: unique([primary.subgenres[0], ...(secondary ? [secondary.subgenres[0]] : [])]),
      tags: unique([...primary.tags, era, noun === 'series' ? 'series' : 'movie']),
      keywords: unique([...cueWords, ...primary.keywords]).slice(0, 6),
      highlights: [`${era === 'classic' ? 'Classic' : `${era} `}${g1} ${noun}`.trim(), primary.highlight, length],
      ageRating: expectedMinRating(genres, `${title} ${hints}`),
      rationale:
        matches.length > 0
          ? `Derived locally from ${hits} genre cue(s) in the title and notes. Nothing left this browser.`
          : `No genre cues were found, so ${FALLBACK_GENRE} was assumed. Nothing left this browser.`,
      confidence: Math.min(0.95, Math.round((0.5 + Math.min(0.35, 0.07 * hits) + (hints ? 0.05 : 0)) * 100) / 100),
      source: 'mock',
    };
  }

  private missingFields(item: MediaItem): QualityIssue[] {
    const issues: QualityIssue[] = [];
    const add = (field: keyof MediaItem, severity: IssueSeverity, message: string): void => {
      issues.push({ field, severity, message });
    };
    if (blank(item.shortSynopsis)) add('shortSynopsis', 'HIGH', 'Short synopsis is missing.');
    if (blank(item.longSynopsis)) add('longSynopsis', 'MEDIUM', 'Long synopsis is missing.');
    if (emptyList(item.genres)) add('genres', 'HIGH', 'No genres are assigned.');
    if (blank(item.ageRating)) add('ageRating', 'HIGH', 'Age rating is missing.');
    else if (ratingIndex(item.ageRating) < 0) add('ageRating', 'MEDIUM', `"${item.ageRating}" is not a recognised age rating.`);
    if (emptyList(item.tags)) add('tags', 'LOW', 'No tags are set.');
    if (emptyList(item.keywords)) add('keywords', 'MEDIUM', 'No search keywords are set.');
    if (emptyList(item.highlights)) add('highlights', 'LOW', 'No highlights are set.');
    if (blank(item.posterUrl)) add('posterUrl', 'MEDIUM', 'Poster image is missing.');
    if (blank(item.backdropUrl)) add('backdropUrl', 'LOW', 'Backdrop image is missing.');
    if (item.type === 'SERIES' && emptyList(item.seasons)) add('seasons', 'HIGH', 'A series needs at least one season.');
    if (item.type === 'MOVIE' && !(item.durationMinutes > 0)) add('durationMinutes', 'MEDIUM', 'Movie duration is missing.');
    return issues;
  }

  private genreMismatch(item: MediaItem): QualityIssue[] {
    if (emptyList(item.genres)) return [];
    const detected = detectGenres(`${item.shortSynopsis ?? ''} ${item.longSynopsis ?? ''}`);
    if (detected.length === 0) return [];
    const assigned = new Set(item.genres.map((g) => g.trim().toLowerCase()));
    if (detected.some((d) => assigned.has(d.genre.toLowerCase()))) return [];
    return [
      {
        field: 'genres',
        severity: 'MEDIUM',
        message: `Synopsis reads as ${detected[0].genre}, but the genres are ${item.genres.join(', ')}.`,
      },
    ];
  }

  private ratingMismatch(item: MediaItem): QualityIssue[] {
    const current = ratingIndex(item.ageRating ?? '');
    if (current < 0) return [];
    const text = `${item.shortSynopsis ?? ''} ${item.longSynopsis ?? ''}`;
    const genres = emptyList(item.genres) ? detectGenres(text).map((d) => d.genre) : item.genres;
    const expected = expectedMinRating(genres, text);
    if (current < AGE_RATING_ORDER.indexOf(expected)) {
      return [
        { field: 'ageRating', severity: 'HIGH', message: `Rated ${item.ageRating}, but the content suggests at least ${expected}.` },
      ];
    }
    const familyOnly = genres.length > 0 && genres.every((g) => FAMILY_GENRES.includes(g));
    if (familyOnly && current >= AGE_RATING_ORDER.indexOf('R')) {
      return [{ field: 'ageRating', severity: 'MEDIUM', message: `Rated ${item.ageRating}, which is unusual for ${genres.join(' / ')} content.` }];
    }
    return [];
  }

  private spoilers(item: MediaItem): QualityIssue[] {
    const issues: QualityIssue[] = [];
    for (const field of ['shortSynopsis', 'longSynopsis'] as const) {
      const match = SPOILER_PATTERN.exec(item[field] ?? '');
      if (match) issues.push({ field, severity: 'MEDIUM', message: `Possible spoiler: "${match[0]}".` });
    }
    return issues;
  }

  private similarity(item: MediaItem, corpus: readonly MediaItem[]): QualityIssue[] {
    const mine = tokenSet(`${item.shortSynopsis ?? ''} ${item.longSynopsis ?? ''}`);
    if (mine.size < MIN_SIMILARITY_TOKENS) return [];
    let best: { title: string; score: number } | null = null;
    for (const other of corpus) {
      if (other.id === item.id) continue;
      const theirs = tokenSet(`${other.shortSynopsis ?? ''} ${other.longSynopsis ?? ''}`);
      if (theirs.size < MIN_SIMILARITY_TOKENS) continue;
      const score = jaccard(mine, theirs);
      if (best === null || score > best.score) best = { title: other.title, score };
    }
    if (best === null || best.score < SIMILARITY_THRESHOLD) return [];
    return [
      {
        field: 'longSynopsis',
        severity: best.score >= NEAR_DUPLICATE_THRESHOLD ? 'HIGH' : 'MEDIUM',
        message: `Description is ${Math.round(best.score * 100)}% similar to "${best.title}".`,
      },
    ];
  }

  private fixes(item: MediaItem, issues: readonly QualityIssue[]): RecommendedFix[] {
    if (issues.length === 0) return [];
    const suggestion = this.build({
      title: item.title,
      type: item.type,
      releaseYear: item.releaseYear,
      durationMinutes: item.durationMinutes,
      hints: [item.shortSynopsis, item.longSynopsis].filter((s) => !blank(s)).join(' '),
    });
    const suggested: Partial<Record<keyof MediaItem, string | string[]>> = {
      shortSynopsis: suggestion.shortSynopsis,
      longSynopsis: suggestion.longSynopsis,
      genres: suggestion.genres,
      tags: suggestion.tags,
      keywords: suggestion.keywords,
      highlights: suggestion.highlights,
      ageRating: suggestion.ageRating,
    };
    const seen = new Set<string>();
    const fixes: RecommendedFix[] = [];
    for (const issue of issues) {
      const key = `${issue.field}:${issue.message}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const value = suggested[issue.field];
      fixes.push({
        field: issue.field,
        action: value === undefined ? `Review ${issue.field}` : `Update ${issue.field}`,
        ...(value === undefined ? {} : { suggestedValue: value }),
      });
    }
    return fixes;
  }
}
