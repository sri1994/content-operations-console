import { ChangeDetectionStrategy, Component, inject, input, signal } from '@angular/core';
import { ReactiveFormsModule } from '@angular/forms';
import { FormBuilder } from '@angular/forms';
import {
  MediaForm,
  addEpisode,
  addSeason,
  moveEpisode,
  moveSeason,
  removeEpisode,
  removeSeason,
} from './media-form';

/** Accordion editor for the `seasons` FormArray; one season is expanded at a time. */
@Component({
  selector: 'ops-season-episode-manager',
  imports: [ReactiveFormsModule],
  templateUrl: './season-episode-manager.html',
  styleUrl: './season-episode-manager.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SeasonEpisodeManager {
  private readonly fb = inject(FormBuilder);

  readonly form = input.required<MediaForm>();
  readonly readOnly = input(false);

  /** Season id currently expanded. */
  protected readonly openId = signal<string | null>(null);

  protected toggle(id: string): void {
    this.openId.update((cur) => (cur === id ? null : id));
  }

  protected add(): void {
    this.openId.set(addSeason(this.fb, this.form()).controls.id.value);
  }

  protected remove(index: number): void {
    removeSeason(this.form(), index);
  }

  protected move(index: number, delta: -1 | 1): void {
    moveSeason(this.form(), index, delta);
  }

  protected addEp(seasonIndex: number): void {
    addEpisode(this.fb, this.form().controls.seasons.at(seasonIndex));
  }

  protected removeEp(seasonIndex: number, index: number): void {
    removeEpisode(this.form().controls.seasons.at(seasonIndex), index);
  }

  protected moveEp(seasonIndex: number, index: number, delta: -1 | 1): void {
    moveEpisode(this.form().controls.seasons.at(seasonIndex), index, delta);
  }
}
