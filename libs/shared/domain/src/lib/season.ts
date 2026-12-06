import { Episode } from './episode';

export interface Season {
  id: string;
  seasonNumber: number;
  title: string;
  episodes: Episode[];
}
