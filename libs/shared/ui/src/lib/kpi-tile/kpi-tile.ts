import { ChangeDetectionStrategy, Component, input } from '@angular/core';

export type KpiTone = 'default' | 'draft' | 'review' | 'published';

/** One headline metric: label, big value, optional hint. Pure presentation. */
@Component({
  selector: 'ops-kpi-tile',
  template: `
    <p class="label">{{ label() }}</p>
    <p class="value" [class]="'tone-' + tone()">{{ value() }}</p>
    @if (hint()) {
      <p class="hint">{{ hint() }}</p>
    }
  `,
  styleUrl: './kpi-tile.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiKpiTileComponent {
  readonly label = input.required<string>();
  readonly value = input.required<string | number>();
  readonly hint = input('');
  readonly tone = input<KpiTone>('default');
}
