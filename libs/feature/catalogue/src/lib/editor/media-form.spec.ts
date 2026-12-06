import { TestBed } from '@angular/core/testing';
import { FormBuilder } from '@angular/forms';
import { MediaItem } from '@ops/shared/domain';
import {
  MediaForm,
  addEpisode,
  addSeason,
  applyTypeRules,
  createMediaForm,
  moveEpisode,
  moveSeason,
  removeEpisode,
  removeSeason,
  splitList,
  toPayload,
} from './media-form';

const series: MediaItem = {
  id: 'm1',
  type: 'SERIES',
  title: ' Show ',
  shortSynopsis: 'short',
  longSynopsis: '',
  genres: ['Drama'],
  subgenres: [],
  tags: ['a', 'b'],
  keywords: [],
  highlights: [],
  ageRating: 'PG',
  releaseYear: 2021,
  durationMinutes: 999,
  posterUrl: '',
  backdropUrl: '',
  workflowState: 'DRAFT',
  readinessScore: 10,
  updatedAt: '2026-01-01T00:00:00.000Z',
  seasons: [
    {
      id: 's1',
      seasonNumber: 1,
      title: 'One',
      episodes: [
        { id: 'e1', episodeNumber: 1, title: 'Pilot', synopsis: '', durationMinutes: 40, airDate: '2021-01-01' },
        { id: 'e2', episodeNumber: 2, title: 'Second', synopsis: '', durationMinutes: 45, airDate: '' },
      ],
    },
    { id: 's2', seasonNumber: 2, title: 'Two', episodes: [] },
  ],
};

describe('media form', () => {
  let fb: FormBuilder;
  let form: MediaForm;
  const seasonIds = (): string[] => form.controls.seasons.controls.map((s) => s.controls.id.value);
  const seasonNos = (): number[] => form.controls.seasons.controls.map((s) => s.controls.seasonNumber.value);
  const epIds = (si = 0): string[] => form.controls.seasons.at(si).controls.episodes.controls.map((e) => e.controls.id.value);
  const epNos = (si = 0): number[] => form.controls.seasons.at(si).controls.episodes.controls.map((e) => e.controls.episodeNumber.value);

  beforeEach(() => {
    fb = TestBed.inject(FormBuilder);
    form = createMediaForm(fb, series);
    applyTypeRules(form);
  });

  it('builds the nested structure from an item', () => {
    expect(form.controls.seasons.length).toBe(2);
    expect(epIds()).toEqual(['e1', 'e2']);
    expect(form.controls.genres.value).toBe('Drama');
    expect(form.valid).toBe(true);
  });

  describe('seasons', () => {
    it('adds a numbered season', () => {
      addSeason(fb, form);
      expect(seasonNos()).toEqual([1, 2, 3]);
    });

    it('removes and renumbers', () => {
      removeSeason(form, 0);
      expect(seasonIds()).toEqual(['s2']);
      expect(seasonNos()).toEqual([1]);
    });

    it('ignores out-of-range removal', () => {
      removeSeason(form, 9);
      removeSeason(form, -1);
      expect(seasonIds()).toEqual(['s1', 's2']);
    });

    it('moves and renumbers, refusing moves past the ends', () => {
      moveSeason(form, 0, 1);
      expect(seasonIds()).toEqual(['s2', 's1']);
      expect(seasonNos()).toEqual([1, 2]);
      moveSeason(form, 0, -1);
      moveSeason(form, 1, 1);
      expect(seasonIds()).toEqual(['s2', 's1']);
    });

    it('flags duplicate season numbers', () => {
      form.controls.seasons.at(1).controls.seasonNumber.setValue(1);
      expect(form.controls.seasons.hasError('duplicateNumber')).toBe(true);
      expect(form.valid).toBe(false);
    });
  });

  describe('episodes', () => {
    it('adds a numbered episode', () => {
      addEpisode(fb, form.controls.seasons.at(0));
      expect(epNos()).toEqual([1, 2, 3]);
    });

    it('removes and renumbers', () => {
      removeEpisode(form.controls.seasons.at(0), 0);
      expect(epIds()).toEqual(['e2']);
      expect(epNos()).toEqual([1]);
    });

    it('moves and renumbers, ignoring edge moves', () => {
      const s = form.controls.seasons.at(0);
      moveEpisode(s, 0, -1);
      expect(epIds()).toEqual(['e1', 'e2']);
      moveEpisode(s, 0, 1);
      expect(epIds()).toEqual(['e2', 'e1']);
      expect(epNos()).toEqual([1, 2]);
    });

    it('is invalid with an empty title, duplicate numbers or a bad air date', () => {
      const s = form.controls.seasons.at(0);
      const ep = s.controls.episodes.at(0);
      ep.controls.title.setValue('');
      expect(form.valid).toBe(false);
      ep.controls.title.setValue('Ok');
      expect(form.valid).toBe(true);
      s.controls.episodes.at(1).controls.episodeNumber.setValue(1);
      expect(s.controls.episodes.hasError('duplicateNumber')).toBe(true);
      s.controls.episodes.at(1).controls.episodeNumber.setValue(2);
      ep.controls.airDate.setValue('01/02/2021');
      expect(form.valid).toBe(false);
    });

    it('does not touch other seasons', () => {
      addEpisode(fb, form.controls.seasons.at(1));
      expect(epIds(0)).toEqual(['e1', 'e2']);
      expect(epNos(1)).toEqual([1]);
    });
  });

  describe('type rules and payload', () => {
    it('SERIES: duration control disabled, payload duration is the episode sum', () => {
      expect(form.controls.durationMinutes.disabled).toBe(true);
      const p = toPayload(form);
      expect(p.durationMinutes).toBe(85);
      expect(p.seasons).toHaveLength(2);
      expect(p.title).toBe('Show');
    });

    it('SERIES without episodes gets duration 0, never NaN', () => {
      removeEpisode(form.controls.seasons.at(0), 1);
      removeEpisode(form.controls.seasons.at(0), 0);
      expect(toPayload(form).durationMinutes).toBe(0);
      form.controls.seasons.clear();
      expect(toPayload(form).durationMinutes).toBe(0);
    });

    it('SERIES treats a cleared episode duration as 0', () => {
      const raw = form.controls.seasons.at(0).controls.episodes.at(0).controls.durationMinutes;
      raw.setValue(null as unknown as number);
      expect(toPayload(form).durationMinutes).toBe(45);
    });

    it('switching to MOVIE enables duration, disables seasons and drops them from the payload', () => {
      form.controls.type.setValue('MOVIE');
      applyTypeRules(form);
      expect(form.controls.durationMinutes.enabled).toBe(true);
      expect(form.controls.seasons.disabled).toBe(true);
      form.controls.durationMinutes.setValue(100);
      const p = toPayload(form);
      expect(p.durationMinutes).toBe(100);
      expect(p.seasons).toBeUndefined();
    });

    it('a disabled seasons array does not block validity', () => {
      form.controls.seasons.at(0).controls.title.setValue('');
      form.controls.type.setValue('MOVIE');
      applyTypeRules(form);
      expect(form.valid).toBe(true);
    });

    it('validates required metadata and boundaries', () => {
      const f = createMediaForm(fb);
      expect(f.valid).toBe(false);
      f.patchValue({ title: 'T', shortSynopsis: 's', genres: ' , ', ageRating: 'G' });
      expect(f.controls.genres.hasError('required')).toBe(true);
      f.patchValue({ genres: 'Drama' });
      expect(f.valid).toBe(true);
      f.controls.releaseYear.setValue(1887);
      expect(f.valid).toBe(false);
      f.controls.releaseYear.setValue(1888);
      expect(f.valid).toBe(true);
      f.controls.durationMinutes.setValue(-1);
      expect(f.valid).toBe(false);
      f.controls.durationMinutes.setValue(0);
      f.controls.shortSynopsis.setValue('x'.repeat(301));
      expect(f.valid).toBe(false);
    });

    it('splits comma lists, trimming blanks', () => {
      expect(splitList(' a, ,b ,, c')).toEqual(['a', 'b', 'c']);
      expect(splitList('')).toEqual([]);
    });

    it('derives readiness from filled fields', () => {
      expect(toPayload(form).readinessScore).toBe(Math.round((3 / 8) * 100)); // short synopsis, genres, tags
    });
  });
});
