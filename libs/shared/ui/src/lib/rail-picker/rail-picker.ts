import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { UiSlideDrawerComponent } from '../slide-drawer/slide-drawer';

export interface RailOption {
  id: string;
  title: string;
  /** Titles already on the rail; used to show a count. */
  count: number;
}

/** Choose which home screen rail a title should be featured on. Pure presentation. */
@Component({
  selector: 'ops-rail-picker',
  imports: [UiSlideDrawerComponent],
  template: `
    <ops-slide-drawer [open]="open()" title="Feature on Home Screen" width="22rem" (closed)="closed.emit()">
      <p class="intro">Pick a rail for <strong>{{ itemTitle() }}</strong>.</p>
      @if (rails().length === 0) {
        <p class="empty">There are no content rails yet. Add one in Home Builder first.</p>
      } @else {
        <ul>
          @for (rail of rails(); track rail.id) {
            <li>
              <button type="button" (click)="picked.emit(rail.id)">
                <span>{{ rail.title }}</span>
                <span class="count">{{ rail.count }} {{ rail.count === 1 ? 'title' : 'titles' }}</span>
              </button>
            </li>
          }
        </ul>
      }
    </ops-slide-drawer>
  `,
  styleUrl: './rail-picker.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiRailPickerComponent {
  readonly open = input.required<boolean>();
  readonly itemTitle = input('');
  readonly rails = input<readonly RailOption[]>([]);

  readonly picked = output<string>();
  readonly closed = output<void>();
}
