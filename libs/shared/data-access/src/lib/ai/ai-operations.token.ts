import { InjectionToken, inject } from '@angular/core';
import { AiOperationsPort } from '@ops/shared/domain';
import { ToastStore } from '../toast/toast.store';
import { AiConfigStore } from './ai-config.store';
import { ByokAiOperationsProvider } from './byok-ai-operations.provider';
import { MockAiOperationsProvider } from './mock-ai-operations.provider';

export const MISSING_KEY_MESSAGE = 'Live AI is selected but no API key is set. Using the local mock instead.';

/**
 * The AI contract features inject. It reads `AiConfigStore` on every call, so switching mode,
 * saving or clearing a key takes effect immediately with no re-provide. Override it with
 * `{ provide: AI_OPERATIONS_PORT, useValue: ... }` to swap the implementation.
 */
export const AI_OPERATIONS_PORT = new InjectionToken<AiOperationsPort>('AI_OPERATIONS_PORT', {
  providedIn: 'root',
  factory: () => {
    const config = inject(AiConfigStore);
    const mock = inject(MockAiOperationsProvider);
    const byok = inject(ByokAiOperationsProvider);
    const toasts = inject(ToastStore);

    const active = (): AiOperationsPort => {
      if (config.mode() !== 'byok') return mock;
      if (!config.hasKey()) {
        toasts.show(MISSING_KEY_MESSAGE, 'warning');
        return mock;
      }
      return byok;
    };

    return {
      generateMetadata: (input) => active().generateMetadata(input),
      evaluateQuality: (item, corpus) => active().evaluateQuality(item, corpus),
    };
  },
});
