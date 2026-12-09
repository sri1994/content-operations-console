import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import {
  AI_OPERATIONS_PORT,
  AiConfigStore,
  CatalogueRepositoryService,
  CurrentUserStore,
  MockAiOperationsProvider,
  ToastStore,
} from '@ops/shared/data-access';
import { AiOperationsPort, AiQualityReport } from '@ops/shared/domain';
import { AiStudio } from './ai-studio';

describe('AiStudio', () => {
  const realMock = new MockAiOperationsProvider();
  let ai: jest.Mocked<AiOperationsPort>;
  let fixture: ComponentFixture<AiStudio>;
  let repo: CatalogueRepositoryService;
  let originalFetch: typeof fetch | undefined;
  let fetchSpy: jest.Mock;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T | null => root().querySelector<T>(sel);
  const rows = (): HTMLElement[] => Array.from(root().querySelectorAll<HTMLElement>('tbody tr'));
  const checkAllBtn = (): HTMLButtonElement => {
    const b = Array.from(root().querySelectorAll('button')).find((x) => /Check(ing)?\b/.test(x.textContent ?? '') && !x.hasAttribute('aria-label'));
    if (!b) throw new Error('no check-all button');
    return b;
  };
  const flush = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>((r) => setTimeout(r, 0));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };

  beforeEach(async () => {
    localStorage.clear();
    sessionStorage.clear();
    originalFetch = globalThis.fetch;
    fetchSpy = jest.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    ai = {
      generateMetadata: jest.fn(),
      evaluateQuality: jest.fn((item, corpus) => realMock.evaluateQuality(item, corpus)),
    };
    await TestBed.configureTestingModule({
      imports: [AiStudio],
      providers: [provideRouter([]), { provide: AI_OPERATIONS_PORT, useValue: ai }],
    }).compileComponents();
    repo = TestBed.inject(CatalogueRepositoryService);
    TestBed.inject(CurrentUserStore).setRole('ADMIN');
    fixture = TestBed.createComponent(AiStudio);
    await flush();
  });

  afterEach(() => {
    globalThis.fetch = originalFetch as typeof fetch;
  });

  it('renders its heading', () => {
    expect(q('h1')?.textContent).toBe('AI Studio');
  });

  it('lists every catalogue title, unchecked, with its stored readiness', () => {
    const items = repo.mediaItems();
    expect(rows()).toHaveLength(items.length);
    expect(rows()[0].textContent).toContain(items[0].title);
    expect(rows()[0].textContent).toContain(`${items[0].readinessScore}%`);
    expect(rows().every((r) => r.textContent?.includes('Not checked'))).toBe(true);
    expect(q('[data-testid="average"]')).toBeNull();
  });

  it('shows an empty state when the catalogue has no titles', async () => {
    for (const m of [...repo.mediaItems()]) repo.remove(m.id);
    await flush();
    expect(q('[data-testid="empty"]')).not.toBeNull();
    expect(q('table')).toBeNull();
    expect(checkAllBtn().disabled).toBe(true);
  });

  describe('Check all titles', () => {
    it('evaluates every title against the whole catalogue and shows the scores and average', async () => {
      checkAllBtn().click();
      await flush();
      const n = repo.mediaItems().length;
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(n);
      for (const call of ai.evaluateQuality.mock.calls) expect(call[1]).toHaveLength(n);
      expect(root().querySelectorAll('tbody ops-score-ring')).toHaveLength(n);
      expect(q('[data-testid="average"]')?.textContent).toMatch(/Average AI quality \d+/);
      expect(checkAllBtn().textContent).toContain('Check all titles');
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('shows progress, disables the button and ignores a second click while running', async () => {
      const pending: ((r: AiQualityReport) => void)[] = [];
      ai.evaluateQuality.mockImplementation(() => new Promise<AiQualityReport>((r) => pending.push(r)));
      checkAllBtn().click();
      await flush();
      expect(checkAllBtn().textContent).toContain(`Checking 0 of ${repo.mediaItems().length}`);
      expect(checkAllBtn().disabled).toBe(true);
      checkAllBtn().click();
      await flush();
      expect(pending).toHaveLength(1);
    });

    it('keeps going when one title fails, leaving only that title unscored', async () => {
      const items = repo.mediaItems();
      ai.evaluateQuality.mockImplementation((item, corpus) =>
        item.id === items[1].id ? Promise.reject(new Error('sk-test-SECRET-1234567890')) : realMock.evaluateQuality(item, corpus),
      );
      checkAllBtn().click();
      await flush();
      expect(rows()[1].textContent).toContain('Not checked');
      expect(root().querySelectorAll('tbody ops-score-ring')).toHaveLength(items.length - 1);
      expect(root().textContent).not.toContain('SECRET');
    });

    it('notes that live checks use the key, once per title', async () => {
      expect(root().textContent).not.toContain('one request with your key');
      TestBed.inject(AiConfigStore).save({ provider: 'anthropic', apiKey: 'sk-test-SECRET-1234567890' });
      await flush();
      expect(root().textContent).toContain('one request with your key');
      expect(root().textContent).not.toContain('SECRET');
    });
  });

  describe('quality report', () => {
    const open = async (index: number): Promise<void> => {
      rows()[index].querySelector<HTMLButtonElement>('button')?.click();
      await flush();
    };

    it('opens the drawer for the chosen title and scores it in the list', async () => {
      const item = repo.mediaItems()[0];
      await open(0);
      expect(q('aside')?.textContent).toContain(item.title);
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(1);
      expect(ai.evaluateQuality.mock.calls[0][0].id).toBe(item.id);
      expect(rows()[0].querySelector('ops-score-ring')).not.toBeNull();
      expect(rows()[1].textContent).toContain('Not checked');
    });

    it('closes the drawer', async () => {
      await open(0);
      q<HTMLButtonElement>('button[aria-label="Close panel"]')?.click();
      await flush();
      expect(q('aside')).toBeNull();
    });

    it('shows a different title when another row is opened', async () => {
      await open(0);
      await open(1);
      expect(q('aside')?.textContent).toContain(repo.mediaItems()[1].title);
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(2);
    });
  });

  describe('deep links', () => {
    const go = async (queryParams: Record<string, string>): Promise<void> => {
      await TestBed.inject(Router).navigate([], { queryParams });
      await flush();
    };

    it('opens the quality drawer for ?drawer=quality', async () => {
      await go({ item: 'm-001', drawer: 'quality' });
      expect(q('aside')?.textContent).toContain(repo.getById('m-001')?.title);
      expect(q('aside')?.textContent).toContain('Quality');
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(1);
    });

    it('opens the enhance drawer for ?drawer=enhance without evaluating quality', async () => {
      await go({ item: 'm-001', drawer: 'enhance' });
      expect(q('aside h2')?.textContent).toBe(`AI Enhance: ${repo.getById('m-001')?.title}`);
      expect(q('ops-ai-metadata-panel')).not.toBeNull();
      expect(ai.evaluateQuality).not.toHaveBeenCalled();
    });

    it('defaults an unknown drawer value to quality', async () => {
      await go({ item: 'm-001', drawer: 'bogus' });
      expect(q('aside h2')?.textContent).toContain('Quality:');
    });

    it('warns and opens nothing for an unknown title', async () => {
      await go({ item: 'nope', drawer: 'quality' });
      expect(q('aside')).toBeNull();
      expect(TestBed.inject(ToastStore).toasts().length).toBe(1);
    });

    it('does nothing without an item param', async () => {
      await go({ drawer: 'enhance' });
      expect(q('aside')).toBeNull();
      expect(TestBed.inject(ToastStore).toasts()).toEqual([]);
    });

    it('opens the enhance drawer from a row button', async () => {
      q<HTMLButtonElement>('tbody button[aria-label^="AI enhance"]')?.click();
      await flush();
      expect(q('aside h2')?.textContent).toContain('AI Enhance:');
    });
  });
});
