import {
  AuditLogEntry,
  Episode,
  HomeSection,
  MediaItem,
  Season,
  WorkflowState,
  readinessScoreOf,
} from '@ops/shared/domain';

/*
 * Curated demo catalogue: public-domain / widely documented titles.
 * Episode titles and synopses are illustrative, not an episode guide.
 * Four items carry deliberate metadata flaws so AI Quality Checks have
 * something to find immediately (see FLAWED_SEED_IDS).
 */

/** Items with intentional metadata flaws. */
export const FLAWED_SEED_IDS = ['m-005', 'm-009', 'm-011', 'm-014'] as const;

interface SeedSpec {
  n: number;
  title: string;
  year: number;
  minutes: number;
  genres: string[];
  subgenres?: string[];
  rating: string;
  state: WorkflowState;
  short: string;
  long: string;
  tags?: string[];
  keywords?: string[];
  highlights?: string[];
  /** Leaves poster and backdrop empty (deliberately low readiness). */
  noArt?: boolean;
  /** Episode titles per season; presence makes the item a SERIES. */
  seasons?: { startYear: number; episodes: string[] }[];
}

function buildSeasons(id: string, series: string, specs: NonNullable<SeedSpec['seasons']>): Season[] {
  return specs.map((s, si) => {
    const seasonNumber = si + 1;
    const episodes: Episode[] = s.episodes.map((title, ei) => ({
      id: `${id}-s${seasonNumber}-e${ei + 1}`,
      episodeNumber: ei + 1,
      title,
      synopsis: `A new instalment of ${series}: ${title}.`,
      durationMinutes: 25,
      airDate: `${s.startYear}-${String(ei + 1).padStart(2, '0')}-15`,
    }));
    return { id: `${id}-s${seasonNumber}`, seasonNumber, title: `Season ${seasonNumber}`, episodes };
  });
}

export type ArtKind = 'poster' | 'backdrop' | 'promo';

const ART_SIZES: Readonly<Record<ArtKind, readonly [number, number]>> = {
  poster: [400, 600],
  backdrop: [1280, 720],
  promo: [1280, 360],
};

const escapeXml = (text: string): string =>
  text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** Deterministic placeholder artwork as an inline SVG data URI: never 404s, no binary assets needed. */
export function artDataUri(title: string, kind: ArtKind): string {
  const [w, h] = ART_SIZES[kind];
  let hash = 0;
  for (const ch of title) hash = (hash * 31 + ch.charCodeAt(0)) % 360;
  const size = Math.round(Math.min(w, h) / 9);
  const svg =
    `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}">` +
    `<defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1">` +
    `<stop offset="0" stop-color="hsl(${hash} 55% 32%)"/><stop offset="1" stop-color="hsl(${(hash + 50) % 360} 60% 14%)"/>` +
    `</linearGradient></defs><rect width="${w}" height="${h}" fill="url(#g)"/>` +
    `<text x="50%" y="50%" fill="#f1f5f9" font-family="Arial, sans-serif" font-size="${size}" font-weight="700" ` +
    `text-anchor="middle" dominant-baseline="middle">${escapeXml(title)}</text></svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function build(spec: SeedSpec): MediaItem {
  const id = `m-${String(spec.n).padStart(3, '0')}`;
  const item: MediaItem = {
    id,
    type: spec.seasons ? 'SERIES' : 'MOVIE',
    title: spec.title,
    shortSynopsis: spec.short,
    longSynopsis: spec.long,
    genres: [...spec.genres],
    subgenres: [...(spec.subgenres ?? [])],
    tags: [...(spec.tags ?? [])],
    keywords: [...(spec.keywords ?? [])],
    highlights: [...(spec.highlights ?? [])],
    ageRating: spec.rating,
    releaseYear: spec.year,
    durationMinutes: spec.minutes,
    posterUrl: spec.noArt ? '' : artDataUri(spec.title, 'poster'),
    backdropUrl: spec.noArt ? '' : artDataUri(spec.title, 'backdrop'),
    workflowState: spec.state,
    readinessScore: 0,
    updatedAt: `2026-0${(spec.n % 9) + 1}-1${spec.n % 9}T09:30:00.000Z`,
  };
  if (spec.seasons) item.seasons = buildSeasons(id, spec.title, spec.seasons);
  item.readinessScore = readinessScoreOf(item);
  return item;
}

const SPECS: SeedSpec[] = [
  {
    n: 1, title: 'Nosferatu', year: 1922, minutes: 94, genres: ['Horror'], subgenres: ['Silent', 'Gothic'],
    rating: 'PG', state: 'PUBLISHED',
    short: 'A real-estate clerk travels to Transylvania and awakens an ancient vampire.',
    long: 'F. W. Murnau’s landmark silent adaptation follows Thomas Hutter to the castle of Count Orlok, whose obsession with Hutter’s wife follows him back to Wisborg and brings plague in his wake. A cornerstone of German Expressionism.',
    tags: ['silent film', 'expressionism', 'vampire'], keywords: ['Murnau', 'Orlok', 'German cinema'],
    highlights: ['Landmark of German Expressionism', 'Restored print'],
  },
  {
    n: 2, title: 'Metropolis', year: 1927, minutes: 153, genres: ['Sci-Fi'], subgenres: ['Silent', 'Dystopian'],
    rating: 'PG', state: 'PUBLISHED',
    short: 'In a towering future city, the son of its master falls for a worker prophet.',
    long: 'Fritz Lang’s monumental vision of a class-divided city of thinkers above and labourers below. Freder, the ruler’s son, crosses the divide and finds himself at the centre of a robotic deception and a looming uprising.',
    tags: ['silent film', 'dystopia', 'robots'], keywords: ['Fritz Lang', 'UFA', 'futurism'],
    highlights: ['Restored full-length cut', 'Influential production design'],
  },
  {
    n: 3, title: 'The General', year: 1926, minutes: 78, genres: ['Comedy'], subgenres: ['Silent', 'War'],
    rating: 'G', state: 'PUBLISHED',
    short: 'A railway engineer chases the stolen locomotive he loves across Civil War lines.',
    long: 'Buster Keaton stars as Johnnie Gray, rejected by the army and scorned by his fiancée, who single-handedly pursues Union raiders who hijacked his beloved engine, the General. Celebrated for its precision stunt work.',
    tags: ['silent film', 'slapstick', 'trains'], keywords: ['Buster Keaton', 'locomotive', 'chase'],
    highlights: ['Keaton’s own stunts', 'Frequently ranked among the best comedies'],
  },
  {
    n: 4, title: 'A Trip to the Moon', year: 1902, minutes: 14, genres: ['Fantasy'], subgenres: ['Silent', 'Short'],
    rating: 'G', state: 'PUBLISHED',
    short: 'A band of astronomers fires a capsule into the eye of the Man in the Moon.',
    long: 'Georges Méliès’s pioneering short sends bold scientists to the lunar surface, where they meet the Selenites and make a hasty escape. A founding work of cinematic special effects.',
    tags: ['silent film', 'short', 'special effects'], keywords: ['Méliès', 'moon', 'early cinema'],
    highlights: ['Pioneering special effects', 'Hand-coloured version available'],
  },
  {
    // FLAW: age rating mismatch — graphic horror content rated G.
    n: 5, title: 'Night of the Living Dead', year: 1968, minutes: 96, genres: ['Horror'], subgenres: ['Zombie'],
    rating: 'G', state: 'DRAFT',
    short: 'Strangers barricade themselves in a farmhouse as the recently dead rise and attack.',
    long: 'George A. Romero’s independent shocker traps a handful of survivors in a rural Pennsylvania farmhouse overnight. Graphic violence and a bleak ending reshaped the horror genre.',
    tags: ['zombies', 'independent'], keywords: ['Romero', 'siege', 'farmhouse'],
    highlights: ['Genre-defining horror'],
  },
  {
    n: 6, title: 'Charade', year: 1963, minutes: 113, genres: ['Thriller'], subgenres: ['Romance', 'Mystery'],
    rating: 'PG', state: 'IN_REVIEW',
    short: 'A widow in Paris is hunted by men who want her late husband’s hidden fortune.',
    long: 'Regina Lampert discovers that her murdered husband stole a fortune and that three of his former associates want it back. With help from a charming stranger, she tries to work out who she can trust.',
    tags: ['paris', 'caper', 'romantic thriller'], keywords: ['Stanley Donen', 'Cary Grant', 'Audrey Hepburn'],
    highlights: ['Hitchcockian twists', 'Paris locations'],
  },
  {
    n: 7, title: 'His Girl Friday', year: 1940, minutes: 92, genres: ['Comedy'], subgenres: ['Screwball', 'Romance'],
    rating: 'G', state: 'PUBLISHED',
    short: 'A newspaper editor schemes to win back his ex-wife and star reporter.',
    long: 'Walter Burns learns his former wife and best reporter Hildy Johnson is about to remarry and quit. He lures her into one last story, a pending execution, in rapid-fire overlapping dialogue.',
    tags: ['screwball', 'newsroom', 'remarriage comedy'], keywords: ['Howard Hawks', 'press', 'fast talking'],
    highlights: ['Rapid-fire overlapping dialogue'],
  },
  {
    n: 8, title: 'The Cabinet of Dr. Caligari', year: 1920, minutes: 76, genres: ['Horror'], subgenres: ['Silent', 'Expressionism'],
    rating: 'PG', state: 'IN_REVIEW',
    short: 'A sinister hypnotist exhibits a sleepwalker at a fairground, and murders follow.',
    long: 'Francis recounts how the mysterious Dr. Caligari and his somnambulist Cesare brought terror to a small town. Painted sets and distorted perspective make it a defining work of German Expressionist cinema.',
    tags: ['silent film', 'expressionism', 'hypnosis'], keywords: ['Wiene', 'Cesare', 'twist ending'],
    highlights: ['Painted expressionist sets'],
  },
  {
    // FLAW: missing long synopsis.
    n: 9, title: 'Plan 9 from Outer Space', year: 1959, minutes: 79, genres: ['Sci-Fi'], subgenres: ['B-movie'],
    rating: 'PG', state: 'DRAFT', noArt: true,
    short: 'Aliens resurrect the dead to stop humanity from building a doomsday weapon.',
    long: '',
    tags: ['cult classic', 'b-movie'], keywords: ['Ed Wood', 'aliens'],
    highlights: [],
  },
  {
    n: 10, title: 'Sherlock Holmes: Dressed to Kill', year: 1946, minutes: 72, genres: ['Mystery'], subgenres: ['Detective'],
    rating: 'PG', state: 'DRAFT',
    short: 'Holmes tracks a puzzle hidden in three music boxes sold at an auction.',
    long: 'A series of thefts and murders leads Holmes and Watson to a trio of music boxes whose tunes conceal the location of stolen engraving plates. Basil Rathbone and Nigel Bruce star in this entry of the long-running series.',
    tags: ['detective', 'universal', 'series entry'], keywords: ['Rathbone', 'Bruce', 'music boxes'],
    highlights: ['Classic Rathbone/Bruce pairing'],
  },
  {
    // FLAW: spoiler text in the short synopsis.
    n: 11, title: 'Detour', year: 1945, minutes: 68, genres: ['Crime'], subgenres: ['Film noir'],
    rating: 'PG', state: 'DRAFT',
    short: 'A hitchhiking pianist gets pulled into disaster. SPOILER: the twist is that Vera dies by accident when the phone cord tightens, so his story seals his fate.',
    long: 'Al Roberts is travelling west to join his girlfriend when a ride with a stranger goes terribly wrong. A cult noir of fatalism and dread, shot in six days on a tiny budget.',
    tags: ['noir', 'b-movie'], keywords: ['Edgar G. Ulmer', 'hitchhiker'],
    highlights: ['Landmark low-budget noir'],
  },
  {
    n: 12, title: 'The Phantom of the Opera', year: 1925, minutes: 93, genres: ['Horror'], subgenres: ['Silent', 'Gothic'],
    rating: 'PG', state: 'IN_REVIEW',
    short: 'A disfigured composer haunts the Paris Opera House and obsesses over a young singer.',
    long: 'Lon Chaney stars as Erik, the masked genius living beneath the Opera Populaire, who coaches soprano Christine Daaé and will stop at nothing to put her in the spotlight. Famous for Chaney’s self-designed makeup.',
    tags: ['silent film', 'opera', 'gothic'], keywords: ['Lon Chaney', 'Universal', 'masquerade'],
    highlights: ['Chaney’s legendary makeup', 'Technicolor masquerade sequence'],
  },
  {
    n: 13, title: 'The Adventures of Robin Hood', year: 1955, minutes: 25, genres: ['Adventure'], subgenres: ['Historical'],
    rating: 'G', state: 'IN_REVIEW',
    short: 'The legendary outlaw of Sherwood Forest defends the poor against a corrupt sheriff.',
    long: 'Richard Greene stars as Robin Hood in this long-running British adventure series, outwitting the Sheriff of Nottingham with the help of Little John, Friar Tuck and the merry men.',
    tags: ['outlaw', 'medieval', 'classic tv'], keywords: ['Sherwood', 'Sheriff of Nottingham', 'archery'],
    highlights: ['Pioneering British TV adventure'],
    seasons: [
      { startYear: 1955, episodes: ['The Coming of Robin Hood', 'The Challenge', 'The Moneylender'] },
      { startYear: 1957, episodes: ['The Bandit of Brittany', 'The Ghost That Failed', 'The Final Arrow'] },
    ],
  },
  {
    // FLAW: thin metadata — near-empty long synopsis, no tags, single keyword.
    n: 14, title: 'Tales of Tomorrow', year: 1951, minutes: 30, genres: ['Sci-Fi'], subgenres: ['Anthology'],
    rating: 'PG-13', state: 'DRAFT', noArt: true,
    short: 'Live anthology of science-fiction stories.',
    long: 'Sci-fi anthology.',
    tags: [], keywords: ['scifi'], highlights: [],
    seasons: [
      { startYear: 1951, episodes: ['Verdict from Space', 'The Duplicates', 'Test Flight'] },
      { startYear: 1952, episodes: ['Ghost Ship', 'The Evil Within', 'Appointment on Mars'] },
    ],
  },
  {
    n: 15, title: 'Dragnet', year: 1951, minutes: 30, genres: ['Crime'], subgenres: ['Police procedural'],
    rating: 'PG', state: 'IN_REVIEW',
    short: 'A Los Angeles detective works the case files, just the facts.',
    long: 'Sergeant Joe Friday and his partner investigate cases drawn from LAPD files in a terse, documentary style that shaped the police procedural for decades.',
    tags: ['police', 'procedural', 'classic tv'], keywords: ['LAPD', 'Joe Friday', 'case files'],
    highlights: ['Defined the police procedural'],
    seasons: [
      { startYear: 1951, episodes: ['The Human Bomb', 'The Big Actor', 'The Big Little Jesus'] },
      { startYear: 1952, episodes: ['The Big Seventeen', 'The Big Girl', 'The Big Break'] },
    ],
  },
  {
    n: 16, title: 'The Lone Ranger', year: 1949, minutes: 30, genres: ['Western'], subgenres: ['Adventure'],
    rating: 'G', state: 'PUBLISHED',
    short: 'A masked lawman and his companion Tonto bring justice to the Old West.',
    long: 'The lone survivor of an ambushed group of Texas Rangers dons a mask and rides with Tonto to protect the frontier. One of the first Western hits of early television.',
    tags: ['western', 'masked hero', 'classic tv'], keywords: ['Tonto', 'Silver', 'Texas Rangers'],
    highlights: ['Early TV Western icon'],
    seasons: [
      { startYear: 1949, episodes: ['Enter the Lone Ranger', 'The Lone Ranger Fights On', 'The Lone Ranger’s Triumph'] },
      { startYear: 1950, episodes: ['The Legion of Old Timers', 'Rustler’s Hideout', 'War Horse'] },
    ],
  },
  {
    n: 17, title: 'Superman', year: 1941, minutes: 9, genres: ['Animation'], subgenres: ['Superhero', 'Short'],
    rating: 'G', state: 'IN_REVIEW',
    short: 'The Fleischer Studios shorts that brought the Man of Steel to the screen.',
    long: 'Lavishly animated theatrical shorts from Fleischer Studios follow Superman as he rescues Metropolis from mad scientists, saboteurs and giant robots. Noted for their art-deco design.',
    tags: ['superhero', 'animation', 'shorts'], keywords: ['Fleischer', 'Metropolis', 'Lois Lane'],
    highlights: ['Art-deco animation style'],
    seasons: [
      { startYear: 1941, episodes: ['Superman', 'The Mechanical Monsters', 'Billion Dollar Limited'] },
      { startYear: 1942, episodes: ['Showdown', 'Eleventh Hour', 'Destruction, Inc.'] },
    ],
  },
  {
    n: 18, title: 'The Cisco Kid', year: 1950, minutes: 30, genres: ['Western'], subgenres: ['Adventure'],
    rating: 'G', state: 'PUBLISHED',
    short: 'A gallant outlaw and his sidekick Pancho ride the frontier righting wrongs.',
    long: 'The Cisco Kid and Pancho travel the Southwest, helping the oppressed and outwitting crooked officials. One of the first television series filmed in colour.',
    tags: ['western', 'classic tv', 'colour tv'], keywords: ['Pancho', 'outlaw hero', 'frontier'],
    highlights: ['Early colour television'],
    seasons: [
      { startYear: 1950, episodes: ['Boomerang', 'Gold Strike', 'Water Rights'] },
      { startYear: 1952, episodes: ['Lost Treasure', 'Stage to Nowhere', 'Fool’s Gold'] },
      { startYear: 1954, episodes: ['Ghost Town', 'The Kid Brother', 'Border Patrol'] },
    ],
  },
];

export function createSeedMedia(): MediaItem[] {
  return SPECS.map(build);
}

export function createSeedHomeSections(): HomeSection[] {
  return [
    {
      id: 'hs-hero', type: 'HERO_BANNER', title: 'Featured', order: 0, visible: true,
      mediaIds: ['m-002', 'm-001', 'm-003'],
      config: { autoplay: true, rotationSeconds: 8, ctaLabel: 'Play now' },
    },
    {
      id: 'hs-horror', type: 'CONTENT_RAIL', title: 'Classic Horror', order: 1, visible: true,
      mediaIds: ['m-001', 'm-008', 'm-012', 'm-005'],
      config: { cardSize: 'MEDIUM', showProgress: false },
    },
    {
      id: 'hs-westerns', type: 'GRID', title: 'Westerns', order: 2, visible: true,
      mediaIds: ['m-016', 'm-018'],
      config: { columns: 4 },
    },
    {
      id: 'hs-promo', type: 'PROMO_BANNER', title: 'Silent Cinema Season', order: 3, visible: true,
      mediaIds: ['m-004'],
      config: {
        imageUrl: artDataUri('Silent Cinema Season', 'promo'),
        ctaLabel: 'Watch now',
        ctaUrl: '/browse/silent',
      },
    },
  ];
}

export function createSeedAuditLogs(): AuditLogEntry[] {
  return [
    { id: 'al-006', at: '2026-03-18T15:20:00.000Z', actor: 'SENIOR_EDITOR', action: 'TRANSITION', mediaId: 'm-013', summary: 'Moved "The Adventures of Robin Hood" DRAFT → IN_REVIEW' },
    { id: 'al-005', at: '2026-03-17T11:05:00.000Z', actor: 'ADMIN', action: 'UPDATE', mediaId: 'm-016', summary: 'Updated metadata for "The Lone Ranger"' },
    { id: 'al-004', at: '2026-03-15T09:40:00.000Z', actor: 'ADMIN', action: 'TRANSITION', mediaId: 'm-003', summary: 'Moved "The General" IN_REVIEW → PUBLISHED' },
    { id: 'al-003', at: '2026-03-12T14:10:00.000Z', actor: 'EDITOR', action: 'CREATE', mediaId: 'm-011', summary: 'Created "Detour"' },
    { id: 'al-002', at: '2026-03-10T10:30:00.000Z', actor: 'EDITOR', action: 'CREATE', mediaId: 'm-009', summary: 'Created "Plan 9 from Outer Space"' },
    { id: 'al-001', at: '2026-03-08T08:00:00.000Z', actor: 'ADMIN', action: 'IMPORT', summary: 'Imported initial catalogue (18 titles)' },
  ];
}

export const SEED_MEDIA: readonly MediaItem[] = createSeedMedia();
export const SEED_HOME_SECTIONS: readonly HomeSection[] = createSeedHomeSections();
export const SEED_AUDIT_LOGS: readonly AuditLogEntry[] = createSeedAuditLogs();
