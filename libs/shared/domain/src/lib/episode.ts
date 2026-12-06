export interface Episode {
  id: string;
  episodeNumber: number;
  title: string;
  synopsis: string;
  durationMinutes: number;
  /** ISO 8601 date (YYYY-MM-DD). */
  airDate: string;
}
