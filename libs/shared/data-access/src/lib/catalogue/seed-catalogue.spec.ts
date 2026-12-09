import {
  FLAWED_SEED_IDS,
  SEED_AUDIT_LOGS,
  SEED_HOME_SECTIONS,
  artDataUri,
  SEED_MEDIA,
  createSeedMedia,
} from './seed-catalogue';

describe('seed catalogue', () => {
  it('has 18 items with unique ids and titles', () => {
    expect(SEED_MEDIA).toHaveLength(18);
    expect(new Set(SEED_MEDIA.map((m) => m.id)).size).toBe(18);
    expect(new Set(SEED_MEDIA.map((m) => m.title)).size).toBe(18);
  });

  it('mixes movies and multi-season series', () => {
    const series = SEED_MEDIA.filter((m) => m.type === 'SERIES');
    expect(series).toHaveLength(6);
    expect(SEED_MEDIA.filter((m) => m.type === 'MOVIE')).toHaveLength(12);
    for (const s of series) {
      expect(s.seasons?.length).toBeGreaterThanOrEqual(2);
      for (const season of s.seasons ?? []) {
        expect(season.episodes.length).toBeGreaterThan(0);
      }
    }
    for (const m of SEED_MEDIA.filter((x) => x.type === 'MOVIE')) {
      expect(m.seasons).toBeUndefined();
    }
  });

  it('has unique season and episode ids', () => {
    const ids = SEED_MEDIA.flatMap((m) => (m.seasons ?? []).flatMap((s) => [s.id, ...s.episodes.map((e) => e.id)]));
    expect(new Set(ids).size).toBe(ids.length);
  });

  it('covers varied genres, ratings and every workflow state', () => {
    expect(new Set(SEED_MEDIA.flatMap((m) => m.genres)).size).toBeGreaterThanOrEqual(7);
    expect(new Set(SEED_MEDIA.map((m) => m.ageRating)).size).toBeGreaterThanOrEqual(3);
    expect(new Set(SEED_MEDIA.map((m) => m.workflowState))).toEqual(
      new Set(['DRAFT', 'IN_REVIEW', 'PUBLISHED']),
    );
  });

  it('has exactly 4 flawed items, each flawed in the documented way', () => {
    expect(FLAWED_SEED_IDS).toHaveLength(4);
    const byId = new Map(SEED_MEDIA.map((m) => [m.id, m]));
    expect(byId.get('m-005')?.ageRating).toBe('G'); // graphic horror rated G
    expect(byId.get('m-009')?.longSynopsis).toBe(''); // missing long synopsis
    expect(byId.get('m-011')?.shortSynopsis).toMatch(/SPOILER/); // spoiler text
    const thin = byId.get('m-014');
    expect(thin?.longSynopsis.length).toBeLessThan(30);
    expect(thin?.tags).toHaveLength(0);
  });

  it('keeps every other item free of those flaws', () => {
    for (const m of SEED_MEDIA.filter((x) => !(FLAWED_SEED_IDS as readonly string[]).includes(x.id))) {
      expect(m.longSynopsis.length).toBeGreaterThan(60);
      expect(m.shortSynopsis).not.toMatch(/spoiler/i);
      expect(m.tags.length).toBeGreaterThan(0);
    }
  });

  it('has home sections whose mediaIds all exist in the seed media', () => {
    const ids = new Set(SEED_MEDIA.map((m) => m.id));
    expect(SEED_HOME_SECTIONS.map((s) => s.type).sort()).toEqual(
      ['CONTENT_RAIL', 'GRID', 'HERO_BANNER', 'PROMO_BANNER'],
    );
    expect(new Set(SEED_HOME_SECTIONS.map((s) => s.order)).size).toBe(4);
    for (const section of SEED_HOME_SECTIONS) {
      for (const id of section.mediaIds) expect(ids.has(id)).toBe(true);
    }
  });

  it('uses inline SVG artwork (no 404-prone file paths), empty only for items without art', () => {
    const isArt = (u: string) => u.startsWith('data:image/svg+xml');
    for (const m of SEED_MEDIA) {
      if (m.posterUrl === '') expect(m.backdropUrl).toBe('');
      else {
        expect(isArt(m.posterUrl)).toBe(true);
        expect(isArt(m.backdropUrl)).toBe(true);
      }
    }
    expect(SEED_MEDIA.some((m) => m.posterUrl === '')).toBe(true);
    for (const s of SEED_HOME_SECTIONS) {
      if (s.type === 'PROMO_BANNER') expect(isArt(s.config.imageUrl)).toBe(true);
    }
  });

  it('generates distinct, escaped, deterministic artwork', () => {
    const a = artDataUri('A & <B>', 'poster');
    expect(a).toBe(artDataUri('A & <B>', 'poster'));
    expect(decodeURIComponent(a)).toContain('A &amp; &lt;B&gt;');
    expect(a).not.toBe(artDataUri('Other', 'poster'));
    expect(decodeURIComponent(artDataUri('X', 'backdrop'))).toContain('width="1280"');
  });

  it('has audit entries referencing existing media', () => {
    const ids = new Set(SEED_MEDIA.map((m) => m.id));
    expect(SEED_AUDIT_LOGS.length).toBeGreaterThanOrEqual(5);
    for (const entry of SEED_AUDIT_LOGS) {
      if (entry.mediaId) expect(ids.has(entry.mediaId)).toBe(true);
    }
  });

  it('factories return independent copies', () => {
    const a = createSeedMedia();
    a[0].title = 'mutated';
    expect(createSeedMedia()[0].title).toBe('Nosferatu');
  });
});
