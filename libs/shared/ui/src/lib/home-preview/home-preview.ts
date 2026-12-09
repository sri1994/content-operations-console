import { ChangeDetectionStrategy, Component, computed, input, signal } from '@angular/core';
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

  private readonly failed = signal<ReadonlySet<string>>(new Set());

  /** The URL to render, or `null` when it is empty or already failed to load (show the fallback tile). */
  protected artFor(url: string | undefined): string | null {
    return url && !this.failed().has(url) ? url : null;
  }

  protected onImageError(url: string): void {
    this.failed.update((set) => new Set(set).add(url));
  }

  /** Grids shrink on small screens so cards stay tappable. */
  protected gridColumns(configured: number): number {
    return this.device() === 'MOBILE_APP' ? Math.min(configured, 2) : configured;
  }
}
