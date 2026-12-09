export const HOME_SECTION_TYPES = [
  'HERO_BANNER',
  'CONTENT_RAIL',
  'GRID',
  'PROMO_BANNER',
] as const;

export type HomeSectionType = (typeof HOME_SECTION_TYPES)[number];

export interface HeroBannerConfig {
  autoplay: boolean;
  rotationSeconds: number;
  ctaLabel: string;
}

export interface ContentRailConfig {
  cardSize: 'SMALL' | 'MEDIUM' | 'LARGE';
  showProgress: boolean;
}

export interface GridConfig {
  columns: number;
}

export interface PromoBannerConfig {
  imageUrl: string;
  ctaLabel: string;
  ctaUrl: string;
}

interface HomeSectionBase {
  id: string;
  title: string;
  /** Zero-based position on the home screen. */
  order: number;
  /** Hidden sections are kept in the layout but not rendered on the home screen. */
  visible: boolean;
  mediaIds: string[];
}

export interface HeroBannerSection extends HomeSectionBase {
  type: 'HERO_BANNER';
  config: HeroBannerConfig;
}

export interface ContentRailSection extends HomeSectionBase {
  type: 'CONTENT_RAIL';
  config: ContentRailConfig;
}

export interface GridSection extends HomeSectionBase {
  type: 'GRID';
  config: GridConfig;
}

export interface PromoBannerSection extends HomeSectionBase {
  type: 'PROMO_BANNER';
  config: PromoBannerConfig;
}

/** Discriminated on `type`, so `config` is always typed for its section. */
export type HomeSection =
  | HeroBannerSection
  | ContentRailSection
  | GridSection
  | PromoBannerSection;
