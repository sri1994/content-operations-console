export const AI_PROVIDER_MODES = ['mock', 'byok'] as const;

/** `mock`: deterministic local heuristics, no network. `byok`: the user's own LLM key. */
export type AiProviderMode = (typeof AI_PROVIDER_MODES)[number];

export const AI_VENDORS = ['anthropic', 'openai', 'gemini'] as const;

export type AiVendor = (typeof AI_VENDORS)[number];

export const AI_VENDOR_LABELS: Readonly<Record<AiVendor, string>> = {
  anthropic: 'Anthropic',
  openai: 'OpenAI',
  gemini: 'Google Gemini',
};

export interface AiProviderConfig {
  provider: AiVendor;
  /** Secret. Session storage only; never logged, never in a URL. */
  apiKey: string;
  /** Overrides the vendor's default model. */
  model?: string;
}
