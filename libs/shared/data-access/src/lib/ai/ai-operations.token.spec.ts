import { TestBed } from '@angular/core/testing';
import { AiOperationsPort, MediaItem } from '@ops/shared/domain';
import { ToastStore } from '../toast/toast.store';
import { AiConfigStore } from './ai-config.store';
import { AI_OPERATIONS_PORT, MISSING_KEY_MESSAGE } from './ai-operations.token';
import { AI_FETCH } from './byok-ai-operations.provider';
import { MockAiOperationsProvider } from './mock-ai-operations.provider';

const SEED = { title: 'Ghost Ranch', type: 'MOVIE' as const };
const SUGGESTION = {
  shortSynopsis: 'LIVE', longSynopsis: 'l', genres: ['Drama'], subgenres: [], tags: [], keywords: [], highlights: [], ageRating: 'PG', rationale: 'r', confidence: 0.9,
};
const liveResponse = (): Response =>
  ({ ok: true, status: 200, json: () => Promise.resolve({ content: [{ type: 'tool_use', input: SUGGESTION }] }) }) as unknown as Response;

describe('AI_OPERATIONS_PORT', () => {
  let fetchMock: jest.Mock<Promise<Response>, [RequestInfo | URL, RequestInit?]>;
  let port: AiOperationsPort;
  let config: AiConfigStore;
  let toasts: ToastStore;
  const mock = new MockAiOperationsProvider();

  beforeEach(() => {
    sessionStorage.clear();
    fetchMock = jest.fn(() => Promise.resolve(liveResponse()));
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: AI_FETCH, useValue: fetchMock }] });
    port = TestBed.inject(AI_OPERATIONS_PORT);
    config = TestBed.inject(AiConfigStore);
    toasts = TestBed.inject(ToastStore);
  });

  it('makes zero network calls in the default mock mode', async () => {
    await port.generateMetadata(SEED);
    await port.evaluateQuality({ id: 'x' } as MediaItem, []);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(toasts.toasts()).toHaveLength(0);
  });

  it('returns the deterministic mock result by default', async () => {
    expect(await port.generateMetadata(SEED)).toEqual(await mock.generateMetadata(SEED));
  });

  it('switches to the live provider when a key is saved', async () => {
    config.save({ provider: 'anthropic', apiKey: 'sk-abc-1234567890' });
    expect((await port.generateMetadata(SEED)).shortSynopsis).toBe('LIVE');
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('switches back to the mock without forgetting the key', async () => {
    config.save({ provider: 'anthropic', apiKey: 'sk-abc-1234567890' });
    config.setMode('mock');
    fetchMock.mockClear();
    expect((await port.generateMetadata(SEED)).shortSynopsis).not.toBe('LIVE');
    expect(fetchMock).not.toHaveBeenCalled();
    expect(config.hasKey()).toBe(true);
  });

  it('returns to the mock after the key is cleared', async () => {
    config.save({ provider: 'anthropic', apiKey: 'sk-abc-1234567890' });
    config.clearKey();
    fetchMock.mockClear();
    await port.generateMetadata(SEED);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('falls back to the mock with a warning, and no request, when byok is selected without a key', async () => {
    config.setMode('byok');
    const r = await port.generateMetadata(SEED);
    expect(fetchMock).not.toHaveBeenCalled();
    expect(r).toEqual(await mock.generateMetadata(SEED));
    expect(toasts.toasts()).toEqual([expect.objectContaining({ kind: 'warning', message: MISSING_KEY_MESSAGE })]);
  });

  it('can be replaced by a test double through DI', async () => {
    const double: AiOperationsPort = {
      generateMetadata: jest.fn(() => Promise.reject(new Error('double'))),
      evaluateQuality: jest.fn(() => Promise.reject(new Error('double'))),
    };
    TestBed.resetTestingModule();
    TestBed.configureTestingModule({ providers: [{ provide: AI_OPERATIONS_PORT, useValue: double }] });
    await expect(TestBed.inject(AI_OPERATIONS_PORT).generateMetadata(SEED)).rejects.toThrow('double');
  });
});
