import { Injectable, computed, signal } from '@angular/core';
import {
  AI_PROVIDER_MODES,
  AI_VENDORS,
  AiProviderConfig,
  AiProviderMode,
  AiVendor,
} from '@ops/shared/domain';

/** The only place a key is ever persisted: this tab's sessionStorage. Never localStorage, cookies, logs or URLs. */
export const AI_SESSION_KEY = 'ops.ai.byok.v1';

/** Overridable per-vendor defaults, used when the user leaves the model blank. */
export const AI_DEFAULT_MODELS: Readonly<Record<AiVendor, string>> = {
  anthropic: 'claude-haiku-5-5',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-3.5-flash-lite',
};

interface StoredAiConfig {
  mode: AiProviderMode;
  provider: AiVendor;
  model: string;
  apiKey: string;
}

const isVendor = (v: unknown): v is AiVendor => AI_VENDORS.some((x) => x === v);
const isMode = (v: unknown): v is AiProviderMode => AI_PROVIDER_MODES.some((x) => x === v);

function load(): StoredAiConfig | null {
  try {
    const raw = sessionStorage.getItem(AI_SESSION_KEY);
    if (raw === null) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const v = parsed as Record<string, unknown>;
    if (isMode(v['mode']) && isVendor(v['provider']) && typeof v['model'] === 'string' && typeof v['apiKey'] === 'string') {
      return { mode: v['mode'], provider: v['provider'], model: v['model'], apiKey: v['apiKey'] };
    }
  } catch {
    // Unavailable storage or corrupt JSON: start from the defaults.
  }
  return null;
}

/**
 * Signal-based AI settings. Holds the BYOK key in memory and mirrors it to sessionStorage only.
 * The raw key is exposed through `getApiKey()` for the live provider; everything the UI sees is masked.
 */
@Injectable({ providedIn: 'root' })
export class AiConfigStore {
  private readonly initial = load();
  private readonly _mode = signal<AiProviderMode>(this.initial?.mode ?? 'mock');
  private readonly _provider = signal<AiVendor>(this.initial?.provider ?? 'anthropic');
  private readonly _model = signal(this.initial?.model ?? '');
  private readonly _apiKey = signal(this.initial?.apiKey ?? '');

  /** The mode the user selected. May be `byok` without a key; the port then falls back to the mock. */
  readonly mode = this._mode.asReadonly();
  readonly provider = this._provider.asReadonly();
  readonly model = this._model.asReadonly();
  readonly hasKey = computed(() => this._apiKey().length > 0);
  /** What will actually run: `byok` only when a key is present. */
  readonly effectiveMode = computed<AiProviderMode>(() => (this._mode() === 'byok' && this.hasKey() ? 'byok' : 'mock'));
  readonly maskedKey = computed(() => {
    const key = this._apiKey();
    if (key.length === 0) return '';
    return key.length >= 12 ? `••••${key.slice(-4)}` : '••••••••';
  });

  /** The model to call: the user's override, else the vendor default. */
  readonly resolvedModel = computed(() => this._model().trim() || AI_DEFAULT_MODELS[this._provider()]);

  /** Raw key for the live provider only. Never log or display it. */
  getApiKey(): string {
    return this._apiKey();
  }

  /**
   * Saves provider/model and, when `apiKey` is non-blank, the key (which activates `byok`).
   * A blank key keeps any key already held, so provider/model can change without retyping it.
   */
  save(config: AiProviderConfig): void {
    if (!isVendor(config.provider)) return;
    this._provider.set(config.provider);
    this._model.set(config.model?.trim() ?? '');
    const key = config.apiKey.trim();
    if (key.length > 0) {
      this._apiKey.set(key);
      this._mode.set('byok');
    }
    this.persist();
  }

  /** Switching back to `mock` keeps the key; selecting `byok` without one is allowed and falls back at call time. */
  setMode(mode: AiProviderMode): void {
    if (!isMode(mode)) return;
    this._mode.set(mode);
    this.persist();
  }

  /** Forgets the key and forces `mock`. */
  clearKey(): void {
    this._apiKey.set('');
    this._mode.set('mock');
    this.persist();
  }

  private persist(): void {
    try {
      if (this._apiKey().length === 0 && this._mode() === 'mock') {
        sessionStorage.removeItem(AI_SESSION_KEY);
        return;
      }
      const stored: StoredAiConfig = {
        mode: this._mode(),
        provider: this._provider(),
        model: this._model(),
        apiKey: this._apiKey(),
      };
      sessionStorage.setItem(AI_SESSION_KEY, JSON.stringify(stored));
    } catch {
      // Storage unavailable: the in-memory state remains authoritative for this page.
    }
  }
}
