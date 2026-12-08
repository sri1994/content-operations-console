import { TestBed } from '@angular/core/testing';
import { AI_DEFAULT_MODELS, AI_SESSION_KEY, AiConfigStore } from './ai-config.store';

const SECRET = 'sk-test-SECRET-1234567890';

function boot(): AiConfigStore {
  TestBed.resetTestingModule();
  return TestBed.inject(AiConfigStore);
}

describe('AiConfigStore', () => {
  beforeEach(() => {
    sessionStorage.clear();
    localStorage.clear();
  });

  it('defaults to mock with no key and writes nothing', () => {
    const store = boot();
    expect(store.mode()).toBe('mock');
    expect(store.effectiveMode()).toBe('mock');
    expect(store.hasKey()).toBe(false);
    expect(store.maskedKey()).toBe('');
    expect(sessionStorage.length).toBe(0);
  });

  it('activates byok when a key is saved', () => {
    const store = boot();
    store.save({ provider: 'openai', apiKey: `  ${SECRET}  `, model: ' gpt-x ' });
    expect(store.mode()).toBe('byok');
    expect(store.effectiveMode()).toBe('byok');
    expect(store.provider()).toBe('openai');
    expect(store.model()).toBe('gpt-x');
    expect(store.getApiKey()).toBe(SECRET);
  });

  it('masks the key and never exposes it through the signals the UI reads', () => {
    const store = boot();
    store.save({ provider: 'anthropic', apiKey: SECRET });
    expect(store.maskedKey()).toBe('••••7890');
    expect(store.maskedKey()).not.toContain('SECRET');
    expect(JSON.stringify([store.mode(), store.provider(), store.model(), store.maskedKey()])).not.toContain(SECRET);
  });

  it('fully masks short keys', () => {
    const store = boot();
    store.save({ provider: 'gemini', apiKey: 'short' });
    expect(store.maskedKey()).toBe('••••••••');
  });

  describe('sessionStorage isolation', () => {
    it('stores the key in sessionStorage only', () => {
      const store = boot();
      store.save({ provider: 'anthropic', apiKey: SECRET });
      expect(sessionStorage.getItem(AI_SESSION_KEY)).toContain(SECRET);
      expect(localStorage.length).toBe(0);
      expect(Object.values(localStorage).join('')).not.toContain(SECRET);
    });

    it('restores the session after a reload (new service instance)', () => {
      boot().save({ provider: 'gemini', apiKey: SECRET, model: 'm1' });
      const again = boot();
      expect(again.mode()).toBe('byok');
      expect(again.provider()).toBe('gemini');
      expect(again.getApiKey()).toBe(SECRET);
    });

    it('does not read a key left in localStorage', () => {
      localStorage.setItem(AI_SESSION_KEY, JSON.stringify({ mode: 'byok', provider: 'openai', model: '', apiKey: SECRET }));
      const store = boot();
      expect(store.hasKey()).toBe(false);
      expect(store.mode()).toBe('mock');
    });

    it('never calls the console with key material', () => {
      const spies = (['log', 'info', 'warn', 'error', 'debug'] as const).map((m) => jest.spyOn(console, m).mockImplementation());
      const store = boot();
      store.save({ provider: 'anthropic', apiKey: SECRET });
      store.setMode('mock');
      store.clearKey();
      for (const s of spies) {
        expect(JSON.stringify(s.mock.calls)).not.toContain(SECRET);
        s.mockRestore();
      }
    });

    it.each([['malformed JSON', '{nope'], ['a non-object', '5'], ['wrong shape', '{"mode":"byok"}'], ['unknown vendor', '{"mode":"byok","provider":"x","model":"","apiKey":"k"}']])(
      'falls back to defaults on %s',
      (_l, raw) => {
        sessionStorage.setItem(AI_SESSION_KEY, raw);
        const store = boot();
        expect(store.mode()).toBe('mock');
        expect(store.hasKey()).toBe(false);
      },
    );

    it('keeps working in memory when storage throws', () => {
      const store = boot();
      const spy = jest.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
        throw new Error('quota');
      });
      expect(() => store.save({ provider: 'openai', apiKey: SECRET })).not.toThrow();
      expect(store.effectiveMode()).toBe('byok');
      spy.mockRestore();
    });
  });

  describe('mode semantics', () => {
    it('switching to mock preserves the key; switching back restores byok', () => {
      const store = boot();
      store.save({ provider: 'anthropic', apiKey: SECRET });
      store.setMode('mock');
      expect(store.effectiveMode()).toBe('mock');
      expect(store.hasKey()).toBe(true);
      expect(sessionStorage.getItem(AI_SESSION_KEY)).toContain(SECRET);
      store.setMode('byok');
      expect(store.effectiveMode()).toBe('byok');
    });

    it('clearing the key forces mock and removes the stored session', () => {
      const store = boot();
      store.save({ provider: 'anthropic', apiKey: SECRET });
      store.clearKey();
      expect(store.mode()).toBe('mock');
      expect(store.hasKey()).toBe(false);
      expect(sessionStorage.getItem(AI_SESSION_KEY)).toBeNull();
    });

    it('allows byok without a key but the effective mode stays mock', () => {
      const store = boot();
      store.setMode('byok');
      expect(store.mode()).toBe('byok');
      expect(store.effectiveMode()).toBe('mock');
    });

    it('a blank key keeps the existing key while provider and model change', () => {
      const store = boot();
      store.save({ provider: 'anthropic', apiKey: SECRET });
      store.save({ provider: 'openai', apiKey: '   ', model: 'gpt-y' });
      expect(store.getApiKey()).toBe(SECRET);
      expect(store.provider()).toBe('openai');
      expect(store.model()).toBe('gpt-y');
    });

    it('a blank key with none held does not activate byok', () => {
      const store = boot();
      store.save({ provider: 'openai', apiKey: '' });
      expect(store.mode()).toBe('mock');
    });

    it('ignores invalid modes and vendors', () => {
      const store = boot();
      store.setMode('nope' as never);
      store.save({ provider: 'nope' as never, apiKey: SECRET });
      expect(store.mode()).toBe('mock');
      expect(store.hasKey()).toBe(false);
    });
  });

  describe('resolvedModel', () => {
    it('uses the vendor default, then the override', () => {
      const store = boot();
      expect(store.resolvedModel()).toBe(AI_DEFAULT_MODELS.anthropic);
      store.save({ provider: 'gemini', apiKey: SECRET });
      expect(store.resolvedModel()).toBe(AI_DEFAULT_MODELS.gemini);
      store.save({ provider: 'gemini', apiKey: '', model: 'custom' });
      expect(store.resolvedModel()).toBe('custom');
    });
  });
});
