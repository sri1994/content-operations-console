import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { HomeSection, MediaItem, PreviewDevice } from '@ops/shared/domain';
import { UiBadgeComponent } from '../badge/badge';

export interface PreviewRow {
  section: HomeSection;
  items: MediaItem[];
}

const isPresent = <T>(v: T | undefined): v is T => v !== undefined;

/** Presentational OTT home screen. Always dark; draft and in-review titles are flagged. */
@Component({
  selector: 'ops-home-preview',
  imports: [UiBadgeComponent],
  templateUrl: './home-preview.html',
  styleUrl: './home-preview.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiHomePreviewComponent {
  readonly sections = input.required<readonly HomeSection[]>();
  readonly media = input.required<readonly MediaItem[]>();
  readonly device = input.required<PreviewDevice>();

  protected readonly rows = computed<PreviewRow[]>(() => {
    const byId = new Map(this.media().map((m) => [m.id, m]));
    return this.sections().map((section) => ({
      section,
      items: section.mediaIds.map((id) => byId.get(id)).filter(isPresent),
    }));
  });

  /** Grids shrink on small screens so cards stay tappable. */
  protected gridColumns(configured: number): number {
    return this.device() === 'MOBILE_APP' ? Math.min(configured, 2) : configured;
  }
}
