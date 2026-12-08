import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  computed,
  effect,
  input,
  output,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  AI_VENDORS,
  AI_VENDOR_LABELS,
  AiProviderConfig,
  AiProviderMode,
  AiVendor,
} from '@ops/shared/domain';

let nextId = 0;

/**
 * AI provider settings in a native `<dialog>`. Pure presentation: the host owns the state.
 * The stored key is never passed in, only a masked hint. A key typed here lives in this
 * component only until Save, then is wiped.
 */
@Component({
  selector: 'ops-ai-settings-modal',
  templateUrl: './ai-settings-modal.html',
  styleUrl: './ai-settings-modal.scss',
  host: { '(click)': 'onDialogClick($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiAiSettingsModalComponent {
  private readonly dialog = viewChild.required<ElementRef<HTMLDialogElement>>('dialog');

  readonly open = input.required<boolean>();
  readonly mode = input<AiProviderMode>('mock');
  readonly provider = input<AiVendor>('anthropic');
  readonly model = input<string>('');
  readonly hasKey = input<boolean>(false);
  /** e.g. `••••1234`. Never the key itself. */
  readonly maskedKey = input<string>('');
  /** Placeholder model per vendor. */
  readonly defaultModels = input<Readonly<Record<AiVendor, string>>>({ anthropic: '', openai: '', gemini: '' });

  /** `apiKey` is blank when the user did not type one, meaning "keep the key already held". */
  readonly saved = output<AiProviderConfig>();
  readonly keyCleared = output<void>();
  readonly modeChange = output<AiProviderMode>();
  readonly closed = output<void>();

  protected readonly vendors = AI_VENDORS;
  protected readonly vendorLabels = AI_VENDOR_LABELS;
  protected readonly uid = `ops-ai-${nextId++}`;

  protected readonly draftProvider = signal<AiVendor>('anthropic');
  protected readonly draftModel = signal('');
  protected readonly draftKey = signal('');
  protected readonly reveal = signal(false);

  /** Nothing to reveal until the user has typed a key: a stored key is never held here. */
  protected readonly canReveal = computed(() => this.draftKey().trim().length > 0);
  protected readonly canSave = computed(() => this.draftKey().trim().length > 0 || this.hasKey());
  protected readonly modelPlaceholder = computed(() => this.defaultModels()[this.draftProvider()]);
  protected readonly isAnthropic = computed(() => this.draftProvider() === 'anthropic');

  constructor() {
    effect(() => {
      const dialog = this.dialog().nativeElement;
      if (this.open()) {
        if (!dialog.open) {
          untracked(() => this.resetDrafts());
          dialog.showModal();
        }
      } else if (dialog.open) {
        dialog.close();
      }
    });
  }

  private resetDrafts(): void {
    this.draftProvider.set(this.provider());
    this.draftModel.set(this.model());
    this.draftKey.set('');
    this.reveal.set(false);
  }

  protected onProvider(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const vendor = AI_VENDORS.find((v) => v === value);
    if (vendor) this.draftProvider.set(vendor);
  }

  protected onModel(event: Event): void {
    this.draftModel.set((event.target as HTMLInputElement).value);
  }

  protected onKey(event: Event): void {
    const value = (event.target as HTMLInputElement).value;
    this.draftKey.set(value);
    if (!value.trim()) this.reveal.set(false);
  }

  protected onMode(value: AiProviderMode): void {
    this.modeChange.emit(value);
  }

  protected toggleReveal(): void {
    this.reveal.update((v) => !v);
  }

  protected onSubmit(event: Event): void {
    event.preventDefault();
    if (!this.canSave()) return;
    const model = this.draftModel().trim();
    this.saved.emit({ provider: this.draftProvider(), apiKey: this.draftKey().trim(), ...(model ? { model } : {}) });
    // Do not keep a secret in component state once it has been handed to the store.
    this.draftKey.set('');
    this.reveal.set(false);
  }

  protected clearKey(): void {
    this.draftKey.set('');
    this.reveal.set(false);
    this.keyCleared.emit();
  }

  protected close(): void {
    this.draftKey.set('');
    this.reveal.set(false);
    this.closed.emit();
  }

  /** Native Esc: keep `open` as the source of truth. */
  protected onNativeCancel(event: Event): void {
    event.preventDefault();
    this.close();
  }

  /** The dialog element itself is only the click target when the ::backdrop is clicked. */
  protected onDialogClick(event: MouseEvent): void {
    if (event.target === this.dialog().nativeElement) this.close();
  }
}
