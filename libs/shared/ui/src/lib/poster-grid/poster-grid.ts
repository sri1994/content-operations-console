import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { MediaItem } from '@ops/shared/domain';
import { UiBadgeComponent } from '../badge/badge';
import { UiScoreRingComponent } from '../score-ring/score-ring';

/** Presentational poster-card grid. Cards are keyboard-focusable buttons. */
@Component({
  selector: 'ops-poster-grid',
  imports: [UiBadgeComponent, UiScoreRingComponent],
  templateUrl: './poster-grid.html',
  styleUrl: './poster-grid.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiPosterGridComponent {
  readonly items = input.required<readonly MediaItem[]>();
  readonly itemClick = output<MediaItem>();
}
