export const MEDIA_TYPES = ['MOVIE', 'SERIES'] as const;

export type MediaType = (typeof MEDIA_TYPES)[number];
