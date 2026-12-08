import { ChangeDetectionStrategy, Component, computed, input, output } from '@angular/core';
import { AiProviderMode } from '@ops/shared/domain';

export const AI_MODE_LABELS: Readonly<Record<AiProviderMode, string>> = {
  mock: 'AI: Local Smart Mock',
  byok: 'AI: Live BYOK',
};

/** Compact header badge showing the active AI mode. Activating it asks the host to open the settings. */
@Component({
  selector: 'ops-ai-mode-badge',
  templateUrl: './ai-mode-badge.html',
  styleUrl: './ai-mode-badge.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiAiModeBadgeComponent {
  readonly mode = input.required<AiProviderMode>();
  readonly activated = output<void>();

  protected readonly text = computed(() => AI_MODE_LABELS[this.mode()]);
}
