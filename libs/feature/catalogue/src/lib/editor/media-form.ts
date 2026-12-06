import {
  AbstractControl,
  FormArray,
  FormBuilder,
  FormControl,
  FormGroup,
  ValidationErrors,
  Validators,
} from '@angular/forms';
import { Episode, MediaItem, MediaType, Season } from '@ops/shared/domain';
import { NewMediaItem, generateId } from '@ops/shared/data-access';

export type EpisodeForm = FormGroup<{
  id: FormControl<string>;
  episodeNumber: FormControl<number>;
  title: FormControl<string>;
  synopsis: FormControl<string>;
  durationMinutes: FormControl<number>;
  airDate: FormControl<string>;
}>;

export type SeasonForm = FormGroup<{
  id: FormControl<string>;
  seasonNumber: FormControl<number>;
  title: FormControl<string>;
  episodes: FormArray<EpisodeForm>;
}>;

/** String-array metadata is edited as comma-separated text. */
export type MediaForm = FormGroup<{
  type: FormControl<MediaType>;
  title: FormControl<string>;
  shortSynopsis: FormControl<string>;
  longSynopsis: FormControl<string>;
  genres: FormControl<string>;
  subgenres: FormControl<string>;
  tags: FormControl<string>;
  keywords: FormControl<string>;
  highlights: FormControl<string>;
  ageRating: FormControl<string>;
  releaseYear: FormControl<number>;
  durationMinutes: FormControl<number>;
  posterUrl: FormControl<string>;
  backdropUrl: FormControl<string>;
  seasons: FormArray<SeasonForm>;
}>;

export const MIN_YEAR = 1888;
export const maxYear = (): number => new Date().getFullYear() + 5;

export const splitList = (text: string): string[] =>
  text
    .split(',')
    .map((s) => s.trim())
    .filter((s) => s !== '');
export const joinList = (list: readonly string[]): string => list.join(', ');

const nonEmptyList = (c: AbstractControl<string>): ValidationErrors | null =>
  splitList(c.value).length > 0 ? null : { required: true };

function uniqueNumbers(key: 'seasonNumber' | 'episodeNumber') {
  return (array: AbstractControl): ValidationErrors | null => {
    const numbers = (array as FormArray<FormGroup>).controls.map((g) => g.getRawValue()[key] as number);
    return new Set(numbers).size === numbers.length ? null : { duplicateNumber: true };
  };
}

export function createEpisodeForm(fb: FormBuilder, e?: Episode, number = 1): EpisodeForm {
  return fb.nonNullable.group({
    id: e?.id ?? generateId('e'),
    episodeNumber: [e?.episodeNumber ?? number, [Validators.required, Validators.min(1)]],
    title: [e?.title ?? '', [Validators.required, Validators.maxLength(200)]],
    synopsis: e?.synopsis ?? '',
    durationMinutes: [e?.durationMinutes ?? 0, [Validators.required, Validators.min(0)]],
    airDate: [e?.airDate ?? '', [Validators.pattern(/^(\d{4}-\d{2}-\d{2})?$/)]],
  });
}

export function createSeasonForm(fb: FormBuilder, s?: Season, number = 1): SeasonForm {
  return fb.nonNullable.group({
    id: s?.id ?? generateId('s'),
    seasonNumber: [s?.seasonNumber ?? number, [Validators.required, Validators.min(1)]],
    title: [s?.title ?? '', [Validators.required, Validators.maxLength(200)]],
    episodes: fb.nonNullable.array((s?.episodes ?? []).map((e) => createEpisodeForm(fb, e)), uniqueNumbers('episodeNumber')),
  });
}

export function createMediaForm(fb: FormBuilder, item?: MediaItem): MediaForm {
  return fb.nonNullable.group({
    type: [item?.type ?? ('MOVIE' as MediaType), Validators.required],
    title: [item?.title ?? '', [Validators.required, Validators.maxLength(200)]],
    shortSynopsis: [item?.shortSynopsis ?? '', [Validators.required, Validators.maxLength(300)]],
    longSynopsis: item?.longSynopsis ?? '',
    genres: [joinList(item?.genres ?? []), nonEmptyList],
    subgenres: joinList(item?.subgenres ?? []),
    tags: joinList(item?.tags ?? []),
    keywords: joinList(item?.keywords ?? []),
    highlights: joinList(item?.highlights ?? []),
    ageRating: [item?.ageRating ?? '', Validators.required],
    releaseYear: [item?.releaseYear ?? new Date().getFullYear(), [Validators.required, Validators.min(MIN_YEAR), Validators.max(maxYear())]],
    durationMinutes: [item?.durationMinutes ?? 0, [Validators.required, Validators.min(0)]],
    posterUrl: item?.posterUrl ?? '',
    backdropUrl: item?.backdropUrl ?? '',
    seasons: fb.nonNullable.array((item?.seasons ?? []).map((s) => createSeasonForm(fb, s)), uniqueNumbers('seasonNumber')),
  });
}

// ---- nested mutations ------------------------------------------------------

const renumberSeasons = (seasons: FormArray<SeasonForm>): void =>
  seasons.controls.forEach((g, i) => g.controls.seasonNumber.setValue(i + 1));
const renumberEpisodes = (episodes: FormArray<EpisodeForm>): void =>
  episodes.controls.forEach((g, i) => g.controls.episodeNumber.setValue(i + 1));

function move<T extends AbstractControl>(array: FormArray<T>, index: number, delta: -1 | 1): boolean {
  const to = index + delta;
  if (index < 0 || index >= array.length || to < 0 || to >= array.length) return false;
  const control = array.at(index) as T;
  array.removeAt(index);
  array.insert(to, control);
  return true;
}

export function addSeason(fb: FormBuilder, form: MediaForm): SeasonForm {
  const season = createSeasonForm(fb, undefined, form.controls.seasons.length + 1);
  form.controls.seasons.push(season);
  return season;
}

export function removeSeason(form: MediaForm, index: number): void {
  if (index < 0 || index >= form.controls.seasons.length) return;
  form.controls.seasons.removeAt(index);
  renumberSeasons(form.controls.seasons);
}

export function moveSeason(form: MediaForm, index: number, delta: -1 | 1): void {
  if (move(form.controls.seasons, index, delta)) renumberSeasons(form.controls.seasons);
}

export function addEpisode(fb: FormBuilder, season: SeasonForm): EpisodeForm {
  const episode = createEpisodeForm(fb, undefined, season.controls.episodes.length + 1);
  season.controls.episodes.push(episode);
  return episode;
}

export function removeEpisode(season: SeasonForm, index: number): void {
  const eps = season.controls.episodes;
  if (index < 0 || index >= eps.length) return;
  eps.removeAt(index);
  renumberEpisodes(eps);
}

export function moveEpisode(season: SeasonForm, index: number, delta: -1 | 1): void {
  if (move(season.controls.episodes, index, delta)) renumberEpisodes(season.controls.episodes);
}

// ---- value -> payload ------------------------------------------------------

export function totalEpisodeMinutes(seasons: readonly Season[]): number {
  return seasons.reduce((sum, s) => sum + s.episodes.reduce((n, e) => n + (Number(e.durationMinutes) || 0), 0), 0);
}

/**
 * Builds the repository payload from `getRawValue()`, which includes disabled controls.
 * SERIES: `durationMinutes` is the sum of episode durations (0 with no episodes).
 * MOVIE: `seasons` is dropped.
 */
export function toPayload(form: MediaForm): NewMediaItem {
  const v = form.getRawValue();
  const isSeries = v.type === 'SERIES';
  const seasons: Season[] = isSeries
    ? v.seasons.map((s) => ({
        id: s.id,
        seasonNumber: s.seasonNumber,
        title: s.title.trim(),
        episodes: s.episodes.map((e) => ({ ...e, title: e.title.trim() })),
      }))
    : [];
  const lists = {
    genres: splitList(v.genres),
    subgenres: splitList(v.subgenres),
    tags: splitList(v.tags),
    keywords: splitList(v.keywords),
    highlights: splitList(v.highlights),
  };
  // Same completeness formula as BulkImportService so imported and hand-edited items score alike.
  const filled =
    [v.shortSynopsis, v.longSynopsis, v.posterUrl, v.backdropUrl].filter((s) => s.trim() !== '').length +
    [lists.genres, lists.tags, lists.keywords, lists.highlights].filter((l) => l.length > 0).length;
  const payload: NewMediaItem = {
    type: v.type,
    title: v.title.trim(),
    shortSynopsis: v.shortSynopsis.trim(),
    longSynopsis: v.longSynopsis.trim(),
    ...lists,
    ageRating: v.ageRating,
    releaseYear: v.releaseYear,
    durationMinutes: isSeries ? totalEpisodeMinutes(seasons) : v.durationMinutes,
    posterUrl: v.posterUrl.trim(),
    backdropUrl: v.backdropUrl.trim(),
    readinessScore: Math.round((filled / 8) * 100),
  };
  if (isSeries) payload.seasons = seasons;
  return payload;
}

/** SERIES derives its duration from episodes and has no own `durationMinutes` input; MOVIE has no seasons. */
export function applyTypeRules(form: MediaForm): void {
  const series = form.controls.type.value === 'SERIES';
  const toggle = (c: AbstractControl, on: boolean): void => {
    if (on && c.disabled) c.enable({ emitEvent: false });
    if (!on && c.enabled) c.disable({ emitEvent: false });
  };
  toggle(form.controls.durationMinutes, !series);
  toggle(form.controls.seasons, series);
  form.updateValueAndValidity({ emitEvent: false });
}
