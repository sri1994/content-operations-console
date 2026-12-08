import { Injectable, InjectionToken, inject } from '@angular/core';
import {
  AiMetadataSuggestion,
  AiOperationsPort,
  AiQualityReport,
  AiVendor,
  IssueSeverity,
  MediaItem,
  MetadataFieldValue,
  MetadataSeedInput,
  QUALITY_DIMENSIONS,
  QualityDimension,
  QualityIssue,
  RecommendedFix,
  qualityIssueId,
  scoreIssues,
} from '@ops/shared/domain';
import { AiConfigStore } from './ai-config.store';
import { AGE_RATING_ORDER, jaccard, tokenSet } from './heuristics';
import { MockAiOperationsProvider } from './mock-ai-operations.provider';
import { ToastStore } from '../toast/toast.store';

/** Injectable transport so tests (and mock mode) can prove no network call happens. */
export const AI_FETCH = new InjectionToken<typeof fetch>('AI_FETCH', {
  providedIn: 'root',
  factory: () => (input, init) => globalThis.fetch(input, init),
});

export const AI_REQUEST_TIMEOUT_MS = 30_000;
/** Similar titles (found locally) sent to the model alongside the item. */
export const MAX_SIMILAR_CANDIDATES = 5;

export type AiRequestErrorKind = 'invalid-key' | 'rate-limited' | 'offline' | 'timeout' | 'server' | 'bad-response';

export class AiRequestError extends Error {
  constructor(readonly kind: AiRequestErrorKind) {
    super(kind);
    this.name = 'AiRequestError';
  }
}

/** User-facing fallback messages. They never contain key material or response bodies. */
export const AI_FALLBACK_MESSAGES: Readonly<Record<AiRequestErrorKind, string>> = {
  'invalid-key': 'Your AI key was rejected. Using the local mock instead.',
  'rate-limited': 'The AI provider rate limit was reached. Using the local mock instead.',
  offline: 'Could not reach the AI provider. Using the local mock instead.',
  timeout: 'The AI provider took too long to respond. Using the local mock instead.',
  server: 'The AI provider had a problem. Using the local mock instead.',
  'bad-response': 'The AI provider returned an unusable response. Using the local mock instead.',
};

const ENDPOINTS = {
  anthropic: 'https://api.anthropic.com/v1/messages',
  openai: 'https://api.openai.com/v1/chat/completions',
  gemini: (model: string): string =>
    `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
} as const;

const MEDIA_FIELDS = [
  'id', 'type', 'title', 'shortSynopsis', 'longSynopsis', 'genres', 'subgenres', 'tags', 'keywords', 'highlights',
  'ageRating', 'releaseYear', 'durationMinutes', 'posterUrl', 'backdropUrl', 'workflowState', 'readinessScore', 'updatedAt', 'seasons',
] as const satisfies readonly (keyof MediaItem)[];
const SEVERITIES = ['LOW', 'MEDIUM', 'HIGH'] as const satisfies readonly IssueSeverity[];

const stringArray = { type: 'array', items: { type: 'string' } } as const;

const SUGGESTION_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['shortSynopsis', 'longSynopsis', 'genres', 'subgenres', 'tags', 'keywords', 'highlights', 'ageRating', 'rationale', 'confidence'],
  properties: {
    shortSynopsis: { type: 'string', description: 'At most 300 characters. No spoilers.' },
    longSynopsis: { type: 'string' },
    genres: stringArray,
    subgenres: stringArray,
    tags: stringArray,
    keywords: stringArray,
    highlights: stringArray,
    ageRating: { type: 'string', enum: [...AGE_RATING_ORDER] },
    rationale: { type: 'string' },
    confidence: { type: 'number', description: '0 to 1' },
  },
} as const;

const REPORT_SCHEMA = {
  type: 'object',
  additionalProperties: false,
  required: ['issues', 'recommendedFixes'],
  properties: {
    issues: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['dimension', 'field', 'severity', 'message', 'explanation'],
        properties: {
          dimension: { type: 'string', enum: [...QUALITY_DIMENSIONS] },
          field: { type: 'string', enum: [...MEDIA_FIELDS] },
          severity: { type: 'string', enum: [...SEVERITIES] },
          message: { type: 'string', description: 'Short label.' },
          explanation: { type: 'string', description: 'Plain English: what is wrong and why it matters.' },
        },
      },
    },
    recommendedFixes: {
      type: 'array',
      items: {
        type: 'object',
        additionalProperties: false,
        required: ['issueIndex', 'field', 'action', 'suggestedValue'],
        properties: {
          issueIndex: { type: 'integer', description: 'Zero-based index into issues.' },
          field: { type: 'string', enum: [...MEDIA_FIELDS] },
          action: { type: 'string' },
          suggestedValue: {
            type: 'array',
            items: { type: 'string' },
            description: 'Corrected value: one string for a text field or rating, several for a list. Empty if a human must decide.',
          },
        },
      },
    },
  },
} as const;

const SYSTEM_PROMPT =
  'You are a metadata quality assistant for a streaming catalogue. Respond only with JSON that matches the provided schema. Never reveal plot twists or endings in synopses.';

interface HttpRequest {
  url: string;
  headers: Record<string, string>;
  body: unknown;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStringArray = (v: unknown): v is string[] => Array.isArray(v) && v.every((x) => typeof x === 'string');
const isField = (v: unknown): v is keyof MediaItem => MEDIA_FIELDS.some((f) => f === v);
const isSeverity = (v: unknown): v is IssueSeverity => SEVERITIES.some((s) => s === v);
const bad = (): AiRequestError => new AiRequestError('bad-response');

function parseSuggestion(value: unknown): AiMetadataSuggestion {
  if (!isRecord(value)) throw bad();
  const { shortSynopsis, longSynopsis, genres, subgenres, tags, keywords, highlights, ageRating, rationale, confidence } = value;
  if (
    typeof shortSynopsis !== 'string' || typeof longSynopsis !== 'string' || typeof ageRating !== 'string' || typeof rationale !== 'string' ||
    !isStringArray(genres) || !isStringArray(subgenres) || !isStringArray(tags) || !isStringArray(keywords) || !isStringArray(highlights) ||
    typeof confidence !== 'number' || !Number.isFinite(confidence)
  ) {
    throw bad();
  }
  return {
    shortSynopsis: shortSynopsis.slice(0, 300),
    longSynopsis,
    genres,
    subgenres,
    tags,
    keywords,
    highlights,
    ageRating,
    rationale,
    confidence: Math.min(1, Math.max(0, confidence)),
    source: 'byok',
  };
}

const isDimension = (v: unknown): v is QualityDimension => QUALITY_DIMENSIONS.some((d) => d === v);
const TEXT_FIELDS: readonly (keyof MediaItem)[] = ['shortSynopsis', 'longSynopsis', 'ageRating'];
const LIST_FIELDS: readonly (keyof MediaItem)[] = ['genres', 'subgenres', 'tags', 'keywords', 'highlights'];

/** Turns the model's string array into the field's value, or undefined when it cannot be applied. */
function fixValue(field: keyof MediaItem, raw: unknown): MetadataFieldValue | undefined {
  if (!isStringArray(raw)) return undefined;
  const items = raw.map((s) => s.trim()).filter((s) => s !== '');
  if (items.length === 0) return undefined;
  if (TEXT_FIELDS.includes(field)) return items.join(' ');
  if (LIST_FIELDS.includes(field)) return [...new Set(items)];
  return undefined;
}

/**
 * Keeps what validates and drops the rest. The model never sets a score: it is computed from
 * the kept issues with the shared rubric, so live and local reports are comparable.
 */
function parseReport(value: unknown, mediaId: string): AiQualityReport {
  if (!isRecord(value) || !Array.isArray(value['issues'])) throw bad();
  const issues: QualityIssue[] = [];
  /** Model index -> kept issue, so fixes can follow their issue. */
  const kept = new Map<number, QualityIssue>();
  value['issues'].forEach((raw: unknown, index: number) => {
    if (
      isRecord(raw) && isDimension(raw['dimension']) && isField(raw['field']) && isSeverity(raw['severity']) &&
      typeof raw['message'] === 'string' && typeof raw['explanation'] === 'string'
    ) {
      const issue: QualityIssue = {
        id: qualityIssueId(raw['dimension'], raw['field'], issues.length),
        dimension: raw['dimension'],
        field: raw['field'],
        severity: raw['severity'],
        message: raw['message'],
        explanation: raw['explanation'],
      };
      issues.push(issue);
      kept.set(index, issue);
    }
  });
  const fixes: RecommendedFix[] = [];
  const rawFixes: unknown = value['recommendedFixes'];
  if (Array.isArray(rawFixes)) {
    for (const raw of rawFixes) {
      if (!isRecord(raw) || typeof raw['issueIndex'] !== 'number' || typeof raw['action'] !== 'string') continue;
      const issue = kept.get(raw['issueIndex']);
      if (!issue) continue;
      // The fix applies to its issue's field, whatever the model wrote in `field`.
      const suggestedValue = fixValue(issue.field, raw['suggestedValue']);
      fixes.push({ issueId: issue.id, field: issue.field, action: raw['action'], ...(suggestedValue === undefined ? {} : { suggestedValue }) });
    }
  }
  return { mediaId, ...scoreIssues(issues), issues, recommendedFixes: fixes, source: 'byok' };
}

function extractJson(text: string): unknown {
  const stripped = text.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '');
  try {
    return JSON.parse(stripped);
  } catch {
    throw bad();
  }
}

/** Pulls the model's JSON out of each vendor's response envelope. */
function extractPayload(vendor: AiVendor, data: unknown): unknown {
  if (!isRecord(data)) throw bad();
  if (vendor === 'anthropic') {
    const blocks = data['content'];
    if (!Array.isArray(blocks)) throw bad();
    const tool = blocks.find((b): b is Record<string, unknown> => isRecord(b) && b['type'] === 'tool_use');
    if (tool) return tool['input'];
    const text = blocks.find((b): b is Record<string, unknown> => isRecord(b) && typeof b['text'] === 'string');
    if (text && typeof text['text'] === 'string') return extractJson(text['text']);
    throw bad();
  }
  if (vendor === 'openai') {
    const choices = data['choices'];
    const first: unknown = Array.isArray(choices) ? choices[0] : undefined;
    const message = isRecord(first) ? first['message'] : undefined;
    if (isRecord(message) && typeof message['content'] === 'string') return extractJson(message['content']);
    throw bad();
  }
  const candidates = data['candidates'];
  const first: unknown = Array.isArray(candidates) ? candidates[0] : undefined;
  const content = isRecord(first) ? first['content'] : undefined;
  const parts = isRecord(content) ? content['parts'] : undefined;
  const part: unknown = Array.isArray(parts) ? parts[0] : undefined;
  if (isRecord(part) && typeof part['text'] === 'string') return extractJson(part['text']);
  throw bad();
}

/**
 * Browser-only live provider. Sends one structured prompt per call straight to the vendor.
 * Any failure (bad key, rate limit, offline, timeout, unusable reply) falls back to the local mock
 * and raises a non-blocking warning toast. The key is only ever placed in a request header.
 */
@Injectable({ providedIn: 'root' })
export class ByokAiOperationsProvider implements AiOperationsPort {
  private readonly config = inject(AiConfigStore);
  private readonly doFetch = inject(AI_FETCH);
  private readonly mock = inject(MockAiOperationsProvider);
  private readonly toasts = inject(ToastStore);

  generateMetadata(input: MetadataSeedInput): Promise<AiMetadataSuggestion> {
    return this.withFallback(
      async () => parseSuggestion(await this.ask('Propose complete catalogue metadata for this title. Write the synopses in the requested tone (default neutral).', input, 'catalogue_metadata', SUGGESTION_SCHEMA)),
      () => this.mock.generateMetadata(input),
    );
  }

  evaluateQuality(item: MediaItem, corpus: MediaItem[]): Promise<AiQualityReport> {
    return this.withFallback(
      async () => {
        const mine = tokenSet(`${item.shortSynopsis} ${item.longSynopsis}`);
        const similar = corpus
          .filter((c) => c.id !== item.id)
          .map((c) => ({ title: c.title, shortSynopsis: c.shortSynopsis, score: jaccard(mine, tokenSet(`${c.shortSynopsis} ${c.longSynopsis}`)) }))
          .filter((c) => c.score >= 0.3)
          .sort((a, b) => b.score - a.score)
          .slice(0, MAX_SIMILAR_CANDIDATES)
          .map(({ title, shortSynopsis }) => ({ title, shortSynopsis }));
        const { posterUrl, backdropUrl, ...rest } = item;
        const payload = { item: { ...rest, hasPoster: posterUrl.trim() !== '', hasBackdrop: backdropUrl.trim() !== '' }, similarTitles: similar };
        const data = await this.ask(
          'Audit this title across five dimensions: COMPLETENESS (missing fields or empty episodes), COPY (too short, repetitive, passive or weak hook), CONSISTENCY (genre, synopsis and age rating disagree), SPOILER (gives away twists or endings) and SIMILARITY (near-duplicate of a similar title). List only real problems, each with a plain-English explanation, and a corrected value where you can offer one. Do not score.',
          payload,
          'quality_report',
          REPORT_SCHEMA,
        );
        return parseReport(data, item.id);
      },
      () => this.mock.evaluateQuality(item, corpus),
    );
  }

  private async withFallback<T>(live: () => Promise<T>, fallback: () => Promise<T>): Promise<T> {
    try {
      return await live();
    } catch (e) {
      const kind: AiRequestErrorKind = e instanceof AiRequestError ? e.kind : 'bad-response';
      this.toasts.show(AI_FALLBACK_MESSAGES[kind], 'warning');
      return fallback();
    }
  }

  private async ask(instruction: string, data: unknown, schemaName: string, schema: object): Promise<unknown> {
    const key = this.config.getApiKey();
    // Never send an empty-key request.
    if (key.length === 0) throw new AiRequestError('invalid-key');
    const vendor = this.config.provider();
    const request = this.buildRequest(vendor, key, this.config.resolvedModel(), `${instruction}\n\n${JSON.stringify(data)}`, schemaName, schema);
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_REQUEST_TIMEOUT_MS);
    let response: Response;
    try {
      response = await this.doFetch(request.url, {
        method: 'POST',
        headers: request.headers,
        body: JSON.stringify(request.body),
        signal: controller.signal,
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
      });
    } catch {
      throw new AiRequestError(controller.signal.aborted ? 'timeout' : 'offline');
    } finally {
      clearTimeout(timer);
    }
    if (response.status === 401 || response.status === 403) throw new AiRequestError('invalid-key');
    if (response.status === 429) throw new AiRequestError('rate-limited');
    if (response.status >= 500) throw new AiRequestError('server');
    if (!response.ok) throw new AiRequestError('bad-response');
    let body: unknown;
    try {
      body = await response.json();
    } catch {
      throw bad();
    }
    return extractPayload(vendor, body);
  }

  private buildRequest(vendor: AiVendor, key: string, model: string, prompt: string, schemaName: string, schema: object): HttpRequest {
    const json = { 'content-type': 'application/json' };
    switch (vendor) {
      case 'anthropic':
        return {
          url: ENDPOINTS.anthropic,
          headers: { ...json, 'x-api-key': key, 'anthropic-version': '2023-06-01', 'anthropic-dangerous-direct-browser-access': 'true' },
          body: {
            model,
            max_tokens: 2048,
            system: SYSTEM_PROMPT,
            messages: [{ role: 'user', content: prompt }],
            tools: [{ name: schemaName, description: 'Return the structured result.', input_schema: schema }],
            tool_choice: { type: 'tool', name: schemaName },
          },
        };
      case 'openai':
        return {
          url: ENDPOINTS.openai,
          headers: { ...json, authorization: `Bearer ${key}` },
          body: {
            model,
            messages: [
              { role: 'system', content: SYSTEM_PROMPT },
              { role: 'user', content: prompt },
            ],
            response_format: { type: 'json_schema', json_schema: { name: schemaName, strict: true, schema } },
          },
        };
      case 'gemini':
        return {
          url: ENDPOINTS.gemini(model),
          // The key goes in a header, never in the query string.
          headers: { ...json, 'x-goog-api-key': key },
          body: {
            systemInstruction: { parts: [{ text: SYSTEM_PROMPT }] },
            contents: [{ role: 'user', parts: [{ text: `${prompt}\n\nReply with JSON matching this schema:\n${JSON.stringify(schema)}` }] }],
            generationConfig: { responseMimeType: 'application/json' },
          },
        };
    }
  }
}
