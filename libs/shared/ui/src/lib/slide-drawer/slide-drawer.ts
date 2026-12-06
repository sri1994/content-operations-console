import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  ElementRef,
  effect,
  inject,
  input,
  output,
  viewChild,
} from '@angular/core';

let nextId = 0;

/**
 * Non-modal slide-over panel: the page behind stays visible and interactive.
 * Esc and the close button emit `closed`; the parent owns the `open` state.
 */
@Component({
  selector: 'ops-slide-drawer',
  templateUrl: './slide-drawer.html',
  styleUrl: './slide-drawer.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiSlideDrawerComponent {
  private readonly doc = inject(DOCUMENT);
  private readonly panel = viewChild<ElementRef<HTMLElement>>('panel');

  readonly open = input.required<boolean>();
  readonly title = input.required<string>();
  readonly side = input<'right' | 'left'>('right');
  readonly width = input('28rem');

  readonly closed = output<void>();

  protected readonly titleId = `ops-drawer-title-${nextId++}`;
  private trigger: HTMLElement | null = null;

  constructor() {
    effect(() => {
      const panel = this.panel()?.nativeElement;
      if (this.open() && panel) {
        const active = this.doc.activeElement;
        this.trigger = active instanceof HTMLElement ? active : null;
        panel.focus();
      } else if (!this.open() && this.trigger) {
        this.trigger.focus();
        this.trigger = null;
      }
    });
  }

  protected close(): void {
    this.closed.emit();
  }
}
