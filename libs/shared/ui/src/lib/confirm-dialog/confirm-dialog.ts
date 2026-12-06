import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  effect,
  input,
  output,
  viewChild,
} from '@angular/core';

let nextId = 0;

/**
 * Modal confirmation built on native `<dialog>`. The parent owns `open`:
 * Esc, backdrop click and Cancel only emit `cancelled`. While `busy`, every
 * dismissal path (including Esc and backdrop) is blocked.
 */
@Component({
  selector: 'ops-confirm-dialog',
  templateUrl: './confirm-dialog.html',
  styleUrl: './confirm-dialog.scss',
  // Backdrop clicks bubble from <dialog> to the host; listening here keeps the dialog element non-interactive for a11y lint.
  host: { '(click)': 'onDialogClick($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiConfirmDialogComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly cancelBtn = viewChild.required<ElementRef<HTMLButtonElement>>('cancelBtn');
  private readonly confirmBtn = viewChild.required<ElementRef<HTMLButtonElement>>('confirmBtn');

  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly message = input('');
  readonly confirmLabel = input('Confirm');
  readonly cancelLabel = input('Cancel');
  readonly variant = input<'default' | 'destructive'>('default');
  readonly busy = input(false);

  readonly confirmed = output<void>();
  readonly cancelled = output<void>();

  protected readonly titleId = `ops-confirm-title-${nextId}`;
  protected readonly messageId = `ops-confirm-message-${nextId++}`;

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open()) {
        if (!dialog.open) {
          dialog.showModal();
          // Destructive actions start on Cancel so Enter never confirms by accident.
          const target = this.variant() === 'destructive' ? this.cancelBtn() : this.confirmBtn();
          target.nativeElement.focus();
        }
      } else if (dialog.open) {
        dialog.close();
      }
    });
  }

  protected onConfirm(): void {
    if (!this.busy()) this.confirmed.emit();
  }

  protected onCancel(): void {
    if (!this.busy()) this.cancelled.emit();
  }

  /** Native Esc. Always prevent the built-in close so `open` stays the source of truth. */
  protected onNativeCancel(event: Event): void {
    event.preventDefault();
    this.onCancel();
  }

  /** The dialog element itself is only the target when the ::backdrop is clicked. */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.onCancel();
  }
}
