import { ChangeDetectionStrategy, Component, input, output } from '@angular/core';
import { ToastMessage } from '@ops/shared/domain';

/** Non-blocking notifications in a polite live region. The host owns the list and the timers. */
@Component({
  selector: 'ops-toast-host',
  templateUrl: './toast-host.html',
  styleUrl: './toast-host.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiToastHostComponent {
  readonly toasts = input.required<readonly ToastMessage[]>();
  readonly dismissed = output<number>();
}
