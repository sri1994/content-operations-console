/** Pure, deterministic text heuristics shared by the local provider and the BYOK candidate picker. No randomness, no clock, no network. */

export const AGE_RATING_ORDER = ['G', 'PG', 'PG-13', 'R', 'TV-MA'] as const;
export type AgeRatingValue = (typeof AGE_RATING_ORDER)[number];

export function ratingIndex(rating: string): number {
  return (AGE_RATING_ORDER as readonly string[]).indexOf(rating.trim().toUpperCase());
}

const STOP_WORDS = new Set(
  'the and for with that this from into over under their them they have has had was were are but not its his her who whom what when where while about after before than then there these those been being will would could should can may might must out one two all any each more most some such only very just also'.split(
    ' ',
  ),
);

export function tokenize(text: string): string[] {
  return text
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length > 2 && !STOP_WORDS.has(t));
}

export function tokenSet(text: string): Set<string> {
  return new Set(tokenize(text));
}

/** |A ∩ B| / |A ∪ B|; 0 when either set is empty. */
export function jaccard(a: ReadonlySet<string>, b: ReadonlySet<string>): number {
  if (a.size === 0 || b.size === 0) return 0;
  let shared = 0;
  for (const t of a) if (b.has(t)) shared++;
  return shared / (a.size + b.size - shared);
}

/** FNV-1a, so the same title always picks the same template. */
export function hashString(value: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < value.length; i++) {
    h ^= value.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h;
}

export interface GenreProfile {
  genre: string;
  /** Token prefixes that signal the genre. */
  cues: readonly string[];
  subgenres: readonly string[];
  tags: readonly string[];
  keywords: readonly string[];
  baseRating: AgeRatingValue;
  /** Phrase used to complete "about ...". */
  focus: string;
  highlight: string;
}

export const GENRE_PROFILES: readonly GenreProfile[] = [
  {
    genre: 'Horror',
    cues: ['haunt', 'ghost', 'monster', 'terror', 'scream', 'nightmare', 'creature', 'vampire', 'zombie', 'demon'],
    subgenres: ['Supernatural Horror', 'Creature Feature'],
    tags: ['scary', 'suspense'],
    keywords: ['fear', 'haunting', 'darkness'],
    baseRating: 'R',
    focus: 'a threat in the dark that will not stay buried',
    highlight: 'Atmospheric, slow-building dread',
  },
  {
    genre: 'Sci-Fi',
    cues: ['space', 'alien', 'robot', 'future', 'planet', 'galax', 'laborator', 'android', 'cyber'],
    subgenres: ['Space Opera', 'Dystopian Sci-Fi'],
    tags: ['futuristic', 'speculative'],
    keywords: ['technology', 'future', 'discovery'],
    baseRating: 'PG',
    focus: 'humanity meeting an unfamiliar future',
    highlight: 'Inventive world-building',
  },
  {
    genre: 'Western',
    cues: ['cowboy', 'outlaw', 'sheriff', 'frontier', 'saloon', 'ranch', 'gunslinger', 'desert', 'posse'],
    subgenres: ['Classic Western', 'Frontier Adventure'],
    tags: ['frontier', 'gunfight'],
    keywords: ['frontier', 'justice', 'outlaw'],
    baseRating: 'PG',
    focus: 'justice and survival on the frontier',
    highlight: 'Sweeping frontier landscapes',
  },
  {
    genre: 'Crime',
    cues: ['detective', 'heist', 'murder', 'police', 'gangster', 'investigat', 'criminal', 'robbery', 'fugitive', 'mystery'],
    subgenres: ['Film Noir', 'Detective Mystery'],
    tags: ['investigation', 'noir'],
    keywords: ['crime', 'investigation', 'suspect'],
    baseRating: 'PG-13',
    focus: 'a crime and the people drawn into solving it',
    highlight: 'Tightly plotted mystery',
  },
  {
    genre: 'Comedy',
    cues: ['comic', 'comedy', 'funny', 'prank', 'hilarious', 'laugh', 'bumbl', 'antic', 'slapstick'],
    subgenres: ['Slapstick', 'Screwball Comedy'],
    tags: ['lighthearted', 'humor'],
    keywords: ['laughs', 'misadventure', 'wit'],
    baseRating: 'PG',
    focus: 'a chain of misadventures that keeps getting funnier',
    highlight: 'Sharp comic timing',
  },
  {
    genre: 'Romance',
    cues: ['love', 'romance', 'romantic', 'wedding', 'courtship', 'affair', 'heart'],
    subgenres: ['Romantic Drama', 'Period Romance'],
    tags: ['love story', 'heartfelt'],
    keywords: ['love', 'relationship', 'devotion'],
    baseRating: 'PG',
    focus: 'a love story tested by circumstance',
    highlight: 'Warm, character-led chemistry',
  },
  {
    genre: 'Adventure',
    cues: ['adventure', 'quest', 'expedition', 'treasure', 'journey', 'pirate', 'explor', 'swashbuck', 'hero', 'voyage'],
    subgenres: ['Swashbuckler', 'Epic Quest'],
    tags: ['action', 'escapade'],
    keywords: ['quest', 'journey', 'daring'],
    baseRating: 'PG',
    focus: 'a daring journey into the unknown',
    highlight: 'Rousing set pieces',
  },
  {
    genre: 'Animation',
    cues: ['animated', 'cartoon', 'animation'],
    subgenres: ['Classic Animation', 'Family Animation'],
    tags: ['animated', 'family-friendly'],
    keywords: ['cartoon', 'colourful', 'playful'],
    baseRating: 'G',
    focus: 'playful characters in a colourful world',
    highlight: 'Distinctive hand-drawn style',
  },
  {
    genre: 'Family',
    cues: ['family', 'children', 'kids', 'puppet', 'playful', 'pets'],
    subgenres: ['Family Adventure', 'Kids & Family'],
    tags: ['family-friendly', 'all ages'],
    keywords: ['family', 'friendship', 'fun'],
    baseRating: 'G',
    focus: 'friendship and fun for the whole household',
    highlight: 'Suitable for all ages',
  },
  {
    genre: 'Thriller',
    cues: ['thriller', 'chase', 'conspir', 'spy', 'kidnap', 'hostage', 'suspens'],
    subgenres: ['Spy Thriller', 'Psychological Thriller'],
    tags: ['tense', 'twisty'],
    keywords: ['suspense', 'conspiracy', 'pursuit'],
    baseRating: 'PG-13',
    focus: 'a conspiracy that tightens with every move',
    highlight: 'Relentless tension',
  },
  {
    genre: 'Documentary',
    cues: ['documentary', 'archive', 'interview', 'footage', 'history', 'nature'],
    subgenres: ['Historical Documentary', 'Nature Documentary'],
    tags: ['non-fiction', 'educational'],
    keywords: ['real story', 'archive', 'insight'],
    baseRating: 'G',
    focus: 'real events seen through the people who lived them',
    highlight: 'Rare archive material',
  },
  {
    genre: 'Drama',
    cues: ['drama', 'struggle', 'tragedy', 'redemption', 'grief', 'sacrific', 'community', 'dilemma'],
    subgenres: ['Character Drama', 'Period Drama'],
    tags: ['character-driven', 'emotional'],
    keywords: ['struggle', 'relationships', 'choices'],
    baseRating: 'PG',
    focus: 'ordinary people facing a defining choice',
    highlight: 'Grounded, human performances',
  },
];

export const FALLBACK_GENRE = 'Drama';

const profileFor = (genre: string): GenreProfile | undefined =>
  GENRE_PROFILES.find((p) => p.genre.toLowerCase() === genre.trim().toLowerCase());

export function profileOrFallback(genre: string): GenreProfile {
  return profileFor(genre) ?? (profileFor(FALLBACK_GENRE) as GenreProfile);
}

export interface GenreMatch {
  genre: string;
  hits: number;
  /** The cue tokens that matched. */
  matched: string[];
}

/** Genres whose cues appear in `text`, strongest first (ties keep profile order). */
export function detectGenres(text: string): GenreMatch[] {
  const tokens = tokenize(text);
  return GENRE_PROFILES.map((p) => {
    const matched = tokens.filter((t) => p.cues.some((c) => t.startsWith(c)));
    return { genre: p.genre, hits: matched.length, matched: [...new Set(matched)] };
  })
    .filter((m) => m.hits > 0)
    .sort((a, b) => b.hits - a.hits);
}

const R_CUES = ['murder', 'blood', 'gore', 'violen', 'killer', 'massacre', 'torture', 'slaughter'];
const MATURE_CUES = ['explicit', 'nudity', 'sexual', 'brutal'];

/** Lowest age rating the described content plausibly warrants. */
export function expectedMinRating(genres: readonly string[], text: string): AgeRatingValue {
  const tokens = tokenize(text);
  const has = (cues: readonly string[]): boolean => tokens.some((t) => cues.some((c) => t.startsWith(c)));
  if (has(MATURE_CUES)) return 'TV-MA';
  if (has(R_CUES)) return 'R';
  const idx = genres.reduce((max, g) => {
    const rating = profileFor(g)?.baseRating;
    return Math.max(max, rating ? AGE_RATING_ORDER.indexOf(rating) : 0);
  }, 0);
  return AGE_RATING_ORDER[idx];
}

/** Phrases that give away plot twists or endings. */
export const SPOILER_PATTERN =
  /\b(dies at the end|dies in the end|dies|is killed|gets killed|turns out|the twist|twist ending|surprise ending|killer is|culprit is|revealed to be|(?:is|was) revealed as|final betrayal|was the killer|all along|reveals? that|in the end)\b/i;

export const FAMILY_GENRES: readonly string[] = ['Animation', 'Family'];

const DARK_CUES = ['murder', 'killer', 'massacre', 'torture', 'slaughter', 'gore', 'blood', 'serial', 'kidnap', 'hostage', 'haunt', 'sinister'];

/** Distinct dark-thriller cues in `text`. */
export function darkCues(text: string): string[] {
  const tokens = tokenize(text);
  return [...new Set(tokens.filter((t) => DARK_CUES.some((c) => t.startsWith(c))))];
}

export const splitSentences = (text: string): string[] =>
  text
    .split(/(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s !== '');

const normaliseSentence = (s: string): string => s.toLowerCase().replace(/[^a-z0-9 ]+/g, '').replace(/\s+/g, ' ').trim();

/** Removes sentences that repeat an earlier one. */
export function dedupeSentences(text: string): string {
  const seen = new Set<string>();
  return splitSentences(text)
    .filter((s) => {
      const key = normaliseSentence(s);
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .join(' ');
}

export const hasRepeatedSentence = (text: string): boolean => dedupeSentences(text) !== splitSentences(text).join(' ');

/** Most-used content word and how often it appears. */
export function mostRepeatedWord(text: string): { word: string; count: number } | null {
  const counts = new Map<string, number>();
  for (const t of tokenize(text)) if (t.length > 3) counts.set(t, (counts.get(t) ?? 0) + 1);
  let best: { word: string; count: number } | null = null;
  for (const [word, count] of counts) if (best === null || count > best.count) best = { word, count };
  return best;
}

const WEAK_OPENER = /^(?:this|it) (?:is|was) (?:a|an|the) (?:story|film|movie|series|show|tale)\b|^(?:a|an) (?:story|film|movie|series|tale) (?:about|of)\b|^(?:follows|the story of)\b/i;
const PASSIVE = /\b(?:is|are|was|were|been|being)\s+(?:\w+ed|taken|given|hidden|chosen|driven|forgotten|stolen|written|broken|beaten|forced|caught)\b/i;

/** What makes the opening sentence a weak hook, or null when it is fine. */
export function weakHook(text: string): 'weak-opener' | 'passive' | null {
  const first = splitSentences(text)[0] ?? '';
  if (WEAK_OPENER.test(first)) return 'weak-opener';
  if (PASSIVE.test(first)) return 'passive';
  return null;
}
