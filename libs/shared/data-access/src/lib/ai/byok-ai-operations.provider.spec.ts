import { TestBed } from '@angular/core/testing';
import { AiVendor, MediaItem, scoreIssues } from '@ops/shared/domain';
import { ToastStore } from '../toast/toast.store';
import { AiConfigStore } from './ai-config.store';
import {
  AI_FALLBACK_MESSAGES,
  AI_FETCH,
  AI_REQUEST_TIMEOUT_MS,
  ByokAiOperationsProvider,
} from './byok-ai-operations.provider';
import { MockAiOperationsProvider } from './mock-ai-operations.provider';

const KEY = 'sk-live-TOPSECRET-9876';

const SUGGESTION = {
  shortSynopsis: 'A sheriff defends a town.',
  longSynopsis: 'A longer story.',
  genres: ['Western'],
  subgenres: ['Classic Western'],
  tags: ['frontier'],
  keywords: ['sheriff'],
  highlights: ['Great finale'],
  ageRating: 'PG',
  rationale: 'From the title.',
  confidence: 1.7,
};
const REPORT = {
  score: 5, // ignored: the client scores with the shared rubric
  issues: [
    { dimension: 'CONSISTENCY', field: 'genres', severity: 'MEDIUM', message: 'Genre mismatch', explanation: 'The labels and the text disagree.' },
    { dimension: 'CONSISTENCY', field: 'notAField', severity: 'LOW', message: 'dropped', explanation: 'x' },
    { dimension: 'CONSISTENCY', field: 'tags', severity: 'WRONG', message: 'dropped too', explanation: 'x' },
    { dimension: 'NOT_A_DIMENSION', field: 'tags', severity: 'LOW', message: 'dropped as well', explanation: 'x' },
    { dimension: 'COPY', field: 'shortSynopsis', severity: 'LOW', message: 'Weak hook', explanation: 'Open with the character.' },
    { dimension: 'COMPLETENESS', field: 'posterUrl', severity: 'MEDIUM', message: 'No poster', explanation: 'Cards need one.' },
  ],
  recommendedFixes: [
    { issueIndex: 0, field: 'genres', action: 'Fix genres', suggestedValue: [' Western ', 'Western', ''] },
    { issueIndex: 1, field: 'tags', action: 'follows a dropped issue', suggestedValue: ['x'] },
    { issueIndex: 4, field: 'shortSynopsis', action: 'Rewrite', suggestedValue: ['A sheriff ', 'defends the town.'] },
    { issueIndex: 5, field: 'posterUrl', action: 'Upload', suggestedValue: ['/p.jpg'] },
    { issueIndex: 99, field: 'tags', action: 'no such issue', suggestedValue: [] },
  ],
};

const item = (over: Partial<MediaItem> = {}): MediaItem => ({
  id: 'i1', type: 'MOVIE', title: 'Sample', shortSynopsis: 'A sheriff defends a frontier town.', longSynopsis: 'Outlaws ride in from the desert.',
  genres: ['Western'], subgenres: [], tags: ['t'], keywords: ['k'], highlights: ['h'], ageRating: 'PG', releaseYear: 1950, durationMinutes: 90,
  posterUrl: '/p.jpg', backdropUrl: '/b.jpg', workflowState: 'DRAFT', readinessScore: 70, updatedAt: '2026-01-01T00:00:00.000Z', ...over,
});

const res = (body: unknown, status = 200): Response =>
  ({ ok: status >= 200 && status < 300, status, json: () => Promise.resolve(body) }) as unknown as Response;

/** Vendor-specific success envelope around `payload`. */
function envelope(vendor: AiVendor, payload: unknown): unknown {
  if (vendor === 'anthropic') return { content: [{ type: 'tool_use', name: 'x', input: payload }] };
  if (vendor === 'openai') return { choices: [{ message: { content: JSON.stringify(payload) } }] };
  return { candidates: [{ content: { parts: [{ text: JSON.stringify(payload) }] } }] };
}

describe('ByokAiOperationsProvider', () => {
  let fetchMock: jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;
  let config: AiConfigStore;
  let toasts: ToastStore;
  let provider: ByokAiOperationsProvider;
  const mock = new MockAiOperationsProvider();

  function setup(vendor: AiVendor = 'anthropic', key = KEY): void {
    sessionStorage.clear();
    fetchMock = jest.fn();
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: AI_FETCH, useValue: fetchMock }] });
    config = TestBed.inject(AiConfigStore);
    toasts = TestBed.inject(ToastStore);
    provider = TestBed.inject(ByokAiOperationsProvider);
    config.save({ provider: vendor, apiKey: key });
  }

  const call = (): { url: string; init: RequestInit; headers: Record<string, string>; body: Record<string, unknown> } => {
    const [url, init] = fetchMock.mock.calls[0];
    const headers = (init?.headers ?? {}) as Record<string, string>;
    return { url: String(url), init: init ?? {}, headers, body: JSON.parse(String(init?.body)) as Record<string, unknown> };
  };
  const seed = { title: 'Ghost Ranch', type: 'MOVIE' as const };

  afterEach(() => jest.useRealTimers());

  describe.each(['anthropic', 'openai', 'gemini'] as const)('%s', (vendor) => {
    beforeEach(() => setup(vendor));

    it('generates metadata from a structured reply, clamping confidence', async () => {
      fetchMock.mockResolvedValue(res(envelope(vendor, SUGGESTION)));
      const r = await provider.generateMetadata(seed);
      expect(r).toMatchObject({ genres: ['Western'], ageRating: 'PG', confidence: 1, source: 'byok' });
      expect(toasts.toasts()).toHaveLength(0);
    });

    it('evaluates quality, dropping invalid issues and scoring client-side', async () => {
      fetchMock.mockResolvedValue(res(envelope(vendor, REPORT)));
      const r = await provider.evaluateQuality(item(), []);
      expect(r.source).toBe('byok');
      expect(r.issues).toEqual([
        { id: 'consistency:genres:0', dimension: 'CONSISTENCY', field: 'genres', severity: 'MEDIUM', message: 'Genre mismatch', explanation: 'The labels and the text disagree.' },
        { id: 'copy:shortSynopsis:1', dimension: 'COPY', field: 'shortSynopsis', severity: 'LOW', message: 'Weak hook', explanation: 'Open with the character.' },
        { id: 'completeness:posterUrl:2', dimension: 'COMPLETENESS', field: 'posterUrl', severity: 'MEDIUM', message: 'No poster', explanation: 'Cards need one.' },
      ]);
      expect(r.recommendedFixes).toEqual([
        { issueId: 'consistency:genres:0', field: 'genres', action: 'Fix genres', suggestedValue: ['Western'] },
        { issueId: 'copy:shortSynopsis:1', field: 'shortSynopsis', action: 'Rewrite', suggestedValue: 'A sheriff defends the town.' },
        { issueId: 'completeness:posterUrl:2', field: 'posterUrl', action: 'Upload' },
      ]);
      const expected = scoreIssues(r.issues);
      expect(r.score).toBe(expected.score);
      expect(r.score).not.toBe(5);
      expect(r.dimensions).toEqual(expected.dimensions);
      expect(r.dimensions).toHaveLength(5);
    });

    it('sends the key in a header only, never in the URL or body', async () => {
      fetchMock.mockResolvedValue(res(envelope(vendor, SUGGESTION)));
      await provider.generateMetadata(seed);
      const { url, headers, body, init } = call();
      expect(url).not.toContain(KEY);
      expect(JSON.stringify(body)).not.toContain(KEY);
      expect(Object.values(headers).some((v) => v.includes(KEY))).toBe(true);
      expect(init.method).toBe('POST');
      expect(init.credentials).toBe('omit');
    });
  });

  it('calls Anthropic with browser-access opt-in and a forced tool', async () => {
    setup('anthropic');
    fetchMock.mockResolvedValue(res(envelope('anthropic', SUGGESTION)));
    await provider.generateMetadata(seed);
    const { url, headers, body } = call();
    expect(url).toBe('https://api.anthropic.com/v1/messages');
    expect(headers['x-api-key']).toBe(KEY);
    expect(headers['anthropic-dangerous-direct-browser-access']).toBe('true');
    expect(body['tool_choice']).toMatchObject({ type: 'tool' });
    expect(body['model']).toBe(config.resolvedModel());
  });

  it('calls OpenAI with a bearer header and a strict JSON schema', async () => {
    setup('openai');
    fetchMock.mockResolvedValue(res(envelope('openai', SUGGESTION)));
    await provider.generateMetadata(seed);
    const { url, headers, body } = call();
    expect(url).toBe('https://api.openai.com/v1/chat/completions');
    expect(headers['authorization']).toBe(`Bearer ${KEY}`);
    expect(body['response_format']).toMatchObject({ type: 'json_schema', json_schema: { strict: true } });
  });

  it('calls Gemini with x-goog-api-key and no key in the query string', async () => {
    setup('gemini');
    config.save({ provider: 'gemini', apiKey: '', model: 'my-model' });
    fetchMock.mockResolvedValue(res(envelope('gemini', SUGGESTION)));
    await provider.generateMetadata(seed);
    const { url, headers } = call();
    expect(url).toBe('https://generativelanguage.googleapis.com/v1beta/models/my-model:generateContent');
    expect(url).not.toContain('key=');
    expect(headers['x-goog-api-key']).toBe(KEY);
  });

  it('accepts a fenced JSON text reply from OpenAI', async () => {
    setup('openai');
    fetchMock.mockResolvedValue(res({ choices: [{ message: { content: `\`\`\`json\n${JSON.stringify(SUGGESTION)}\n\`\`\`` } }] }));
    expect((await provider.generateMetadata(seed)).genres).toEqual(['Western']);
  });

  it('sends only the closest similar titles, not the whole corpus', async () => {
    setup('openai');
    fetchMock.mockResolvedValue(res(envelope('openai', REPORT)));
    const near = Array.from({ length: 8 }, (_, i) => item({ id: `n${i}`, title: `Near ${i}` }));
    const far = item({ id: 'far', title: 'Far', shortSynopsis: 'Robots in space.', longSynopsis: 'A galaxy far away with aliens.' });
    await provider.evaluateQuality(item(), [item(), ...near, far]);
    const text = JSON.stringify(call().body);
    expect(text).toContain('Near 0');
    expect(text).not.toContain('Near 5');
    expect(text).not.toContain('"Far"');
  });

  describe('graceful fallback to the local mock', () => {
    beforeEach(() => setup('anthropic'));

    const expectFallback = async (message: string): Promise<void> => {
      const r = await provider.generateMetadata(seed);
      expect(r).toEqual(await mock.generateMetadata(seed));
      expect(r.source).toBe('mock');
      expect(toasts.toasts()).toEqual([expect.objectContaining({ kind: 'warning', message })]);
      expect(JSON.stringify(toasts.toasts())).not.toContain(KEY);
    };

    it.each([401, 403])('on an invalid key (%d)', async (status) => {
      fetchMock.mockResolvedValue(res({ error: KEY }, status));
      await expectFallback(AI_FALLBACK_MESSAGES['invalid-key']);
    });

    it('when rate limited', async () => {
      fetchMock.mockResolvedValue(res({}, 429));
      await expectFallback(AI_FALLBACK_MESSAGES['rate-limited']);
    });

    it('on a server error', async () => {
      fetchMock.mockResolvedValue(res({}, 503));
      await expectFallback(AI_FALLBACK_MESSAGES['server']);
    });

    it('when offline', async () => {
      fetchMock.mockRejectedValue(new TypeError('Failed to fetch'));
      await expectFallback(AI_FALLBACK_MESSAGES['offline']);
    });

    it('on timeout', async () => {
      jest.useFakeTimers();
      fetchMock.mockImplementation(
        (_url, init) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => reject(new DOMException('aborted', 'AbortError')));
          }),
      );
      const pending = provider.generateMetadata(seed);
      await jest.advanceTimersByTimeAsync(AI_REQUEST_TIMEOUT_MS);
      expect(await pending).toEqual(await mock.generateMetadata(seed));
      expect(toasts.toasts()[0].message).toBe(AI_FALLBACK_MESSAGES['timeout']);
    });

    it('on a rejected request (4xx)', async () => {
      fetchMock.mockResolvedValue(res({}, 400));
      await expectFallback(AI_FALLBACK_MESSAGES['bad-response']);
    });

    it.each([
      ['non-JSON body', { ok: true, status: 200, json: () => Promise.reject(new SyntaxError('x')) } as unknown as Response],
      ['an empty envelope', res({})],
      ['the wrong shape', res(envelope('anthropic', { shortSynopsis: 5 }))],
      ['a null payload', res(envelope('anthropic', null))],
    ])('on %s', async (_label, response) => {
      fetchMock.mockResolvedValue(response);
      await expectFallback(AI_FALLBACK_MESSAGES['bad-response']);
    });

    it('falls back when the quality report has no issues array', async () => {
      fetchMock.mockResolvedValue(res(envelope('anthropic', { score: 90 })));
      const r = await provider.evaluateQuality(item(), []);
      expect(r.source).toBe('mock');
      expect(toasts.toasts()[0].message).toBe(AI_FALLBACK_MESSAGES['bad-response']);
    });

    it('accepts a live report with no problems and scores it 100', async () => {
      fetchMock.mockResolvedValue(res(envelope('anthropic', { issues: [], recommendedFixes: [] })));
      const r = await provider.evaluateQuality(item(), []);
      expect(r).toMatchObject({ score: 100, issues: [], recommendedFixes: [], source: 'byok' });
    });

    it('also falls back for quality evaluation', async () => {
      fetchMock.mockResolvedValue(res({}, 429));
      const r = await provider.evaluateQuality(item(), []);
      expect(r).toEqual(await mock.evaluateQuality(item(), []));
      expect(r.source).toBe('mock');
      expect(toasts.toasts()).toHaveLength(1);
    });

    it('does not stack the same warning on repeated failures', async () => {
      fetchMock.mockResolvedValue(res({}, 429));
      await provider.generateMetadata(seed);
      await provider.generateMetadata(seed);
      expect(toasts.toasts()).toHaveLength(1);
    });
  });

  it('never sends a request when the key is empty', async () => {
    setup('anthropic');
    config.clearKey();
    const r = await provider.generateMetadata(seed);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r).toEqual(await mock.generateMetadata(seed));
    expect(toasts.toasts()[0].message).toBe(AI_FALLBACK_MESSAGES['invalid-key']);
  });
});
