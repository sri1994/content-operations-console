import { Injectable } from '@angular/core';
import {
  AiMetadataSuggestion,
  AiOperationsPort,
  AiQualityReport,
  AiTone,
  IssueSeverity,
  MediaItem,
  MetadataFieldValue,
  MetadataSeedInput,
  QualityIssue,
  RecommendedFix,
  qualityIssueId,
  scoreIssues,
} from '@ops/shared/domain';
import {
  AGE_RATING_ORDER,
  FAMILY_GENRES,
  SPOILER_PATTERN,
  darkCues,
  dedupeSentences,
  detectGenres,
  expectedMinRating,
  hasRepeatedSentence,
  hashString,
  jaccard,
  mostRepeatedWord,
  profileOrFallback,
  ratingIndex,
  splitSentences,
  tokenSet,
  weakHook,
  FALLBACK_GENRE,
} from './heuristics';

/** Description similarity at or above this is flagged. */
export const SIMILARITY_THRESHOLD = 0.6;
/** Similarity at or above this is a HIGH severity near-duplicate. */
export const NEAR_DUPLICATE_THRESHOLD = 0.8;
/** Short synopses under this many characters read as stubs. */
const MIN_SHORT_CHARS = 40;
/** Long synopses under this many characters read as stubs. */
const MIN_LONG_CHARS = 120;
/** A content word used this often in the long synopsis is flagged. */
const REPEATED_WORD_LIMIT = 4;
/** Descriptions with fewer distinct words than this are too short to compare reliably. */
const MIN_SIMILARITY_TOKENS = 5;

/** Closing line per tone. `neutral` adds nothing, so untoned output is unchanged. */
const TONE_CLOSERS: Readonly<Record<AiTone, string>> = {
  neutral: '',
  dramatic: 'Every choice carries weight, and nothing stays buried for long.',
  playful: 'It never takes itself too seriously, and that is half the fun.',
  'family-friendly': 'A good pick for watching together.',
  cinematic: 'Rich in atmosphere, it is made to be seen on the biggest screen available.',
};

type DraftField = 'shortSynopsis' | 'longSynopsis' | 'genres' | 'tags' | 'keywords' | 'highlights' | 'ageRating';
interface Fix {
  action: string;
  /** Computed only when the report is built. Absent or undefined means manual review. */
  value?: () => MetadataFieldValue | undefined;
}
interface Finding {
  issue: Omit<QualityIssue, 'id'>;
  fix: Fix;
}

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
    const findings: Finding[] = [
      ...this.completeness(item),
      ...this.copy(item),
      ...this.consistency(item),
      ...this.spoilers(item),
      ...this.similarity(item, corpus),
    ];
    const issues: QualityIssue[] = findings.map((f, i) => ({ ...f.issue, id: qualityIssueId(f.issue.dimension, f.issue.field, i) }));
    const fixes: RecommendedFix[] = findings.map((f, i) => {
      const value = f.fix.value?.();
      return {
        issueId: issues[i].id,
        field: f.issue.field,
        action: f.fix.action,
        ...(value === undefined ? {} : { suggestedValue: value }),
      };
    });
    return Promise.resolve({ mediaId: item.id, ...scoreIssues(issues), issues, recommendedFixes: fixes, source: 'mock' });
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

  /** What a whole-record rewrite of this item would look like. Used to fill gaps. */
  private draftFor(item: MediaItem, withHints = true): AiMetadataSuggestion {
    return this.build({
      title: item.title,
      type: item.type,
      releaseYear: item.releaseYear,
      durationMinutes: item.durationMinutes,
      hints: withHints ? [item.shortSynopsis, item.longSynopsis].filter((x) => !blank(x)).join(' ') : '',
    });
  }

  private completeness(item: MediaItem): Finding[] {
    const out: Finding[] = [];
    const add = (
      field: keyof MediaItem,
      severity: IssueSeverity,
      message: string,
      explanation: string,
      fix: Fix,
    ): void => {
      out.push({ issue: { dimension: 'COMPLETENESS', field, severity, message, explanation }, fix });
    };
    const generate = (key: DraftField, label: string): Fix => ({
      action: `Fill in ${label} from the title and notes`,
      value: () => this.draftFor(item)[key],
    });
    const manual = (action: string): Fix => ({ action });

    if (blank(item.shortSynopsis)) {
      add('shortSynopsis', 'HIGH', 'Short synopsis is missing.', 'Listings, search results and cards show the short synopsis. Without it the title looks unfinished.', generate('shortSynopsis', 'a short synopsis'));
    }
    if (blank(item.longSynopsis)) {
      add('longSynopsis', 'MEDIUM', 'Long synopsis is missing.', 'The detail page has no description to tell viewers what the title is about.', generate('longSynopsis', 'a long synopsis'));
    }
    if (emptyList(item.genres)) {
      add('genres', 'HIGH', 'No genres are assigned.', 'Genres drive browsing rows and recommendations. A title with none is hard to find.', generate('genres', 'genres'));
    }
    if (blank(item.ageRating)) {
      add('ageRating', 'HIGH', 'Age rating is missing.', 'Every title needs an age rating before it can be shown to viewers.', generate('ageRating', 'an age rating'));
    } else if (ratingIndex(item.ageRating) < 0) {
      add('ageRating', 'MEDIUM', `"${item.ageRating}" is not a recognised age rating.`, 'Parental controls only understand the standard ratings, so this value may be ignored.', generate('ageRating', 'a standard age rating'));
    }
    if (emptyList(item.tags)) add('tags', 'LOW', 'No tags are set.', 'Tags help editors group and filter titles.', generate('tags', 'tags'));
    if (emptyList(item.keywords)) add('keywords', 'MEDIUM', 'No search keywords are set.', 'Search relies on keywords, so viewers may not find this title by theme.', generate('keywords', 'keywords'));
    if (emptyList(item.highlights)) add('highlights', 'LOW', 'No highlights are set.', 'Highlights give viewers a quick reason to press play.', generate('highlights', 'highlights'));
    if (blank(item.posterUrl)) add('posterUrl', 'MEDIUM', 'Poster image is missing.', 'Cards and rows need a poster. A placeholder is shown instead.', manual('Upload a poster image'));
    if (blank(item.backdropUrl)) add('backdropUrl', 'LOW', 'Backdrop image is missing.', 'The detail page hero uses the backdrop.', manual('Upload a backdrop image'));
    if (item.type === 'SERIES') {
      const seasons = Array.isArray(item.seasons) ? item.seasons : [];
      if (seasons.length === 0) {
        add('seasons', 'HIGH', 'A series needs at least one season.', 'With no seasons there is nothing to play.', manual('Add a season with its episodes'));
      } else {
        const empty = seasons.filter((s) => !Array.isArray(s.episodes) || s.episodes.length === 0);
        if (empty.length > 0) {
          add('seasons', 'MEDIUM', `${empty.length} season(s) have no episodes.`, `Season ${empty.map((s) => s.seasonNumber).join(', ')} would open empty for viewers.`, manual('Add the missing episodes'));
        }
        const bare = seasons.flatMap((s) => (Array.isArray(s.episodes) ? s.episodes : [])).filter((e) => blank(e.synopsis)).length;
        if (bare > 0) {
          add('seasons', 'LOW', `${bare} episode(s) have no synopsis.`, 'Episode lists look sparse without a short description for each episode.', manual('Write episode synopses'));
        }
      }
    }
    if (item.type === 'MOVIE' && !(item.durationMinutes > 0)) {
      add('durationMinutes', 'MEDIUM', 'Movie duration is missing.', 'Duration is shown on the detail page and used for scheduling.', manual('Enter the running time'));
    }
    return out;
  }

  private copy(item: MediaItem): Finding[] {
    const out: Finding[] = [];
    const short = typeof item.shortSynopsis === 'string' ? item.shortSynopsis.trim() : '';
    const long = typeof item.longSynopsis === 'string' ? item.longSynopsis.trim() : '';
    const add = (field: 'shortSynopsis' | 'longSynopsis', severity: IssueSeverity, message: string, explanation: string, fix: Fix): void => {
      out.push({ issue: { dimension: 'COPY', field, severity, message, explanation }, fix });
    };

    if (short !== '' && short.length < MIN_SHORT_CHARS) {
      add('shortSynopsis', 'MEDIUM', `Short synopsis is only ${short.length} characters.`, 'A one-line description this brief does not tell viewers enough to choose the title.', {
        action: 'Replace with a fuller short synopsis',
        value: () => this.draftFor(item).shortSynopsis,
      });
    }
    if (long !== '' && long.length < MIN_LONG_CHARS) {
      add('longSynopsis', 'LOW', `Long synopsis is only ${long.length} characters.`, 'The detail page description reads as a stub.', {
        action: 'Replace with a fuller long synopsis',
        value: () => this.draftFor(item).longSynopsis,
      });
    }
    for (const [field, text] of [['shortSynopsis', short], ['longSynopsis', long]] as const) {
      if (text !== '' && hasRepeatedSentence(text)) {
        add(field, 'MEDIUM', 'A sentence is repeated.', 'The same sentence appears more than once, which reads as a copy-and-paste slip.', {
          action: 'Remove the repeated sentence',
          value: () => dedupeSentences(text),
        });
      }
    }
    const repeated = mostRepeatedWord(long);
    if (long !== '' && repeated && repeated.count >= REPEATED_WORD_LIMIT) {
      add('longSynopsis', 'LOW', `"${repeated.word}" is used ${repeated.count} times.`, 'Leaning on the same word makes the description feel repetitive. Vary the wording.', { action: 'Reword to vary the language' });
    }
    const hook = weakHook(short);
    if (hook === 'weak-opener') {
      add('shortSynopsis', 'LOW', 'The synopsis opens with a weak hook.', 'Openers like "This is a story about…" waste the first words. Start with the character, conflict or stakes.', { action: 'Rewrite the opening line' });
    } else if (hook === 'passive') {
      add('shortSynopsis', 'LOW', 'The opening line is passive.', 'Passive phrasing ("was taken", "is hidden") is less gripping than naming who does what.', { action: 'Rewrite the opening line in the active voice' });
    }
    return out;
  }

  private consistency(item: MediaItem): Finding[] {
    const text = `${item.shortSynopsis ?? ''} ${item.longSynopsis ?? ''}`;
    const genres = Array.isArray(item.genres) ? item.genres : [];
    const out: Finding[] = [];
    const detected = detectGenres(text);
    const detectedGenres = (): MetadataFieldValue | undefined =>
      detected.length > 0 ? detected.slice(0, 2).map((d) => d.genre) : undefined;

    // Comedy label on a dark synopsis is reported on its own, instead of as a generic genre mismatch.
    const dark = darkCues(text);
    const isComedy = genres.some((g) => g.trim().toLowerCase() === 'comedy');
    const hasComedyCues = detected.some((d) => d.genre === 'Comedy');
    let genreFlagged = false;
    if (isComedy && dark.length >= 2 && !hasComedyCues) {
      genreFlagged = true;
      out.push({
        issue: {
          dimension: 'CONSISTENCY',
          field: 'genres',
          severity: 'MEDIUM',
          message: `Labelled Comedy, but the synopsis reads as dark (${dark.slice(0, 3).join(', ')}).`,
          explanation: 'Viewers browsing Comedy expect something light. A dark synopsis under that genre sets the wrong expectation.',
        },
        fix: { action: 'Replace Comedy with the genre the synopsis describes', value: detectedGenres },
      });
    }
    if (!genreFlagged && genres.length > 0 && detected.length > 0) {
      const assigned = new Set(genres.map((g) => g.trim().toLowerCase()));
      if (!detected.some((d) => assigned.has(d.genre.toLowerCase()))) {
        out.push({
          issue: {
            dimension: 'CONSISTENCY',
            field: 'genres',
            severity: 'MEDIUM',
            message: `Synopsis reads as ${detected[0].genre}, but the genres are ${genres.join(', ')}.`,
            explanation: 'The genre labels and the description disagree, so the title may be recommended to the wrong audience.',
          },
          fix: { action: `Use the genre the synopsis describes (${detected[0].genre})`, value: detectedGenres },
        });
      }
    }

    const current = ratingIndex(item.ageRating ?? '');
    if (current >= 0) {
      const ratingGenres = genres.length > 0 ? genres : detected.map((d) => d.genre);
      const expected = expectedMinRating(ratingGenres, text);
      if (current < AGE_RATING_ORDER.indexOf(expected)) {
        const violent = darkCues(text);
        out.push({
          issue: {
            dimension: 'CONSISTENCY',
            field: 'ageRating',
            severity: 'HIGH',
            message: `Rated ${item.ageRating}, but the content suggests at least ${expected}.`,
            explanation:
              violent.length > 0
                ? `The synopsis mentions ${violent.slice(0, 3).join(', ')}, which does not fit a ${item.ageRating} rating. Under-rating can expose younger viewers to unsuitable content.`
                : `The genres (${ratingGenres.join(', ')}) usually carry at least ${expected}. Under-rating can expose younger viewers to unsuitable content.`,
          },
          fix: { action: `Raise the age rating to ${expected}`, value: () => expected },
        });
      } else {
        const familyOnly = ratingGenres.length > 0 && ratingGenres.every((g) => FAMILY_GENRES.includes(g));
        if (familyOnly && current >= AGE_RATING_ORDER.indexOf('R')) {
          out.push({
            issue: {
              dimension: 'CONSISTENCY',
              field: 'ageRating',
              severity: 'MEDIUM',
              message: `Rated ${item.ageRating}, which is unusual for ${ratingGenres.join(' / ')} content.`,
              explanation: 'A mature rating on family content hides it from the audience it was made for. Check whether the rating or the genre is wrong.',
            },
            fix: { action: 'Confirm the rating or the genre with the editor' },
          });
        }
      }
    }
    return out;
  }

  private spoilers(item: MediaItem): Finding[] {
    const out: Finding[] = [];
    for (const field of ['shortSynopsis', 'longSynopsis'] as const) {
      const text = typeof item[field] === 'string' ? item[field] : '';
      const match = SPOILER_PATTERN.exec(text);
      if (!match) continue;
      out.push({
        issue: {
          dimension: 'SPOILER',
          field,
          severity: 'MEDIUM',
          message: `Possible spoiler: "${match[0]}".`,
          explanation: 'Synopses are read before watching. Giving away a twist or an ending spoils the story for new viewers.',
        },
        fix: {
          action: 'Remove the sentence that gives away the plot',
          value: () => {
            const kept = splitSentences(text).filter((s) => !SPOILER_PATTERN.test(s)).join(' ');
            return kept === '' ? undefined : kept;
          },
        },
      });
    }
    return out;
  }

  private similarity(item: MediaItem, corpus: readonly MediaItem[]): Finding[] {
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
    const pct = Math.round(best.score * 100);
    return [
      {
        issue: {
          dimension: 'SIMILARITY',
          field: 'longSynopsis',
          severity: best.score >= NEAR_DUPLICATE_THRESHOLD ? 'HIGH' : 'MEDIUM',
          message: `Description is ${pct}% similar to "${best.title}".`,
          explanation: `Nearly the same wording as "${best.title}" makes the two titles hard to tell apart and can look like copied content.`,
        },
        fix: { action: 'Rewrite the long synopsis so it is specific to this title', value: () => this.draftFor(item, false).longSynopsis },
      },
    ];
  }
}
