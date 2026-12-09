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
import { MediaResult, PaletteResult } from '@ops/shared/domain';
import { UiBadgeComponent } from '../badge/badge';
import { UiScoreRingComponent } from '../score-ring/score-ring';

export type PaletteQuickTarget = 'quality' | 'enhance';

export interface PaletteQuickAction {
  result: MediaResult;
  target: PaletteQuickTarget;
}

let nextId = 0;

/**
 * Command palette modal. Pure presentation: the host owns `open`, `query`, `results` and
 * `activeIndex`, and acts on the outputs. Focuses the input on open and restores focus on close.
 */
@Component({
  selector: 'ops-command-palette-modal',
  imports: [UiBadgeComponent, UiScoreRingComponent],
  templateUrl: './command-palette-modal.html',
  styleUrl: './command-palette-modal.scss',
  // Backdrop clicks bubble from <dialog> to the host.
  host: { '(click)': 'onHostClick($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiCommandPaletteModalComponent {
  private readonly doc = inject(DOCUMENT);
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');
  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private opener: HTMLElement | null = null;

  readonly open = input.required<boolean>();
  readonly query = input('');
  readonly results = input<readonly PaletteResult[]>([]);
  readonly activeIndex = input(0);

  readonly queryChange = output<string>();
  readonly activeIndexChange = output<number>();
  readonly selectResult = output<PaletteResult>();
  readonly quickAction = output<PaletteQuickAction>();
  readonly closed = output<void>();

  protected readonly uid = nextId++;
  protected readonly listId = `ops-palette-list-${this.uid}`;
  protected readonly optionId = (i: number): string => `ops-palette-option-${this.uid}-${i}`;

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open()) {
        if (!dialog.open) {
          const active = this.doc.activeElement;
          this.opener = active instanceof HTMLElement ? active : null;
          dialog.showModal();
          this.field().nativeElement.focus();
          this.field().nativeElement.select();
        }
      } else if (dialog.open) {
        dialog.close();
        this.opener?.focus();
        this.opener = null;
      }
    });
  }

  protected onInput(event: Event): void {
    if (event.target instanceof HTMLInputElement) this.queryChange.emit(event.target.value);
  }

  protected onKeydown(event: KeyboardEvent): void {
    const n = this.results().length;
    switch (event.key) {
      case 'ArrowDown':
        event.preventDefault();
        if (n > 0) this.activeIndexChange.emit((this.activeIndex() + 1) % n);
        break;
      case 'ArrowUp':
        event.preventDefault();
        if (n > 0) this.activeIndexChange.emit((this.activeIndex() - 1 + n) % n);
        break;
      case 'Enter': {
        event.preventDefault();
        const result = this.results()[this.activeIndex()];
        if (result) this.selectResult.emit(result);
        break;
      }
      case 'Escape':
        event.preventDefault();
        this.closed.emit();
        break;
    }
  }

  protected onNativeCancel(event: Event): void {
    event.preventDefault();
    this.closed.emit();
  }

  protected onHostClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.closed.emit();
  }

  protected quick(event: Event, result: MediaResult, target: PaletteQuickTarget): void {
    event.stopPropagation();
    this.quickAction.emit({ result, target });
  }

  protected label(result: PaletteResult): string {
    return result.kind === 'media' ? result.item.title : result.label;
  }
}
