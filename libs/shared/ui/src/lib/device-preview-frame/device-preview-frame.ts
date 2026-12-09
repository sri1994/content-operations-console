import {
  ChangeDetectionStrategy,
  Component,
  DestroyRef,
  ElementRef,
  afterNextRender,
  computed,
  inject,
  input,
  signal,
} from '@angular/core';
import { DEVICE_FRAMES, PreviewDevice } from '@ops/shared/domain';

/** Largest ratio (never above 1) that fits `frameWidth` into `availableWidth`. Unmeasured width means no scaling. */
export function computeFrameScale(frameWidth: number, availableWidth: number): number {
  if (!(availableWidth > 0) || !(frameWidth > 0)) return 1;
  return Math.min(1, availableWidth / frameWidth);
}

/**
 * Renders projected content in a fixed logical viewport (e.g. 1920×1080) and scales it
 * to the width currently available, so wide devices never overflow the canvas.
 */
@Component({
  selector: 'ops-device-preview-frame',
  templateUrl: './device-preview-frame.html',
  styleUrl: './device-preview-frame.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiDevicePreviewFrameComponent {
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly destroyRef = inject(DestroyRef);

  readonly device = input.required<PreviewDevice>();

  private readonly availableWidth = signal(0);

  protected readonly frame = computed(() => DEVICE_FRAMES[this.device()]);
  readonly scale = computed(() => computeFrameScale(this.frame().width, this.availableWidth()));
  protected readonly scaledWidth = computed(() => this.frame().width * this.scale());
  protected readonly scaledHeight = computed(() => this.frame().height * this.scale());

  constructor() {
    afterNextRender(() => {
      const el = this.host.nativeElement;
      this.availableWidth.set(el.clientWidth);
      if (typeof ResizeObserver === 'undefined') return;
      const observer = new ResizeObserver((entries) => {
        const width = entries[0]?.contentRect.width;
        if (width !== undefined) this.availableWidth.set(width);
      });
      observer.observe(el);
      this.destroyRef.onDestroy(() => observer.disconnect());
    });
  }
}
