import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AI_OPERATIONS_PORT,
  AiConfigStore,
  CatalogueRepositoryService,
  CurrentUserStore,
  MockAiOperationsProvider,
  NewMediaItem,
  PermissionDeniedError,
} from '@ops/shared/data-access';
import { AiOperationsPort, AiQualityReport, MediaItem, UserRole, readinessScoreOf, scoreIssues } from '@ops/shared/domain';
import { QualityReportDrawer } from './quality-report-drawer';

/** Different wording from NEW_ITEM, so two created items are not flagged as near-duplicates. */
const LIGHTHOUSE = {
  shortSynopsis: 'A vampire haunts a lonely lighthouse, and fog hides every footstep.',
  longSynopsis: 'A vampire haunts a lonely lighthouse as the keepers lock every window, waiting for sunrise while fog rolls across the cliffs and the creature circles the tower.',
};

const NEW_ITEM: NewMediaItem = {
  type: 'MOVIE',
  title: 'Night Stalker',
  shortSynopsis: 'A ghost haunts the old manor, and a killer leaves blood on every door.',
  longSynopsis: 'A ghost haunts the old manor as the family and their guests barricade the doors, waiting for dawn while blood stains the stairs and the killer waits.',
  genres: ['Horror'],
  subgenres: [],
  tags: ['scary'],
  keywords: ['fear'],
  highlights: ['Dread'],
  ageRating: 'G',
  releaseYear: 1999,
  durationMinutes: 90,
  posterUrl: '/p.jpg',
  backdropUrl: '/b.jpg',
  readinessScore: 50,
};

describe('QualityReportDrawer', () => {
  const realMock = new MockAiOperationsProvider();
  let ai: jest.Mocked<AiOperationsPort>;
  let fixture: ComponentFixture<QualityReportDrawer>;
  let repo: CatalogueRepositoryService;
  let user: CurrentUserStore;
  let evaluated: { id: string; score: number }[];
  let closed: number;
  let originalFetch: typeof fetch | undefined;
  let fetchSpy: jest.Mock;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T | null => root().querySelector<T>(sel);
  const need = <T extends HTMLElement>(sel: string): T => {
    const el = q<T>(sel);
    if (!el) throw new Error(`missing ${sel}`);
    return el;
  };
  const card = (dimension: string, field: string): HTMLElement => need(`[data-issue^="${dimension}:${field}:"]`);
  const btn = (scope: ParentNode, label: string): HTMLButtonElement => {
    const b = Array.from(scope.querySelectorAll('button')).find((x) => x.textContent?.replace(/\s+/g, ' ').trim() === label);
    if (!b) throw new Error(`no button ${label}`);
    return b;
  };
  /** Lets Angular settle and any pending promise chain (the port is async) finish. */
  const flush = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>((r) => setTimeout(r, 0));
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  };
  const click = async (b: HTMLElement): Promise<void> => {
    b.click();
    await flush();
  };
  const show = async (id: string | null, role: UserRole = 'ADMIN'): Promise<void> => {
    user.setRole(role);
    fixture.componentRef.setInput('itemId', id);
    fixture.componentRef.setInput('open', true);
    await flush();
  };
  const create = (over: Partial<NewMediaItem> = {}): MediaItem => repo.create({ ...NEW_ITEM, ...over });
  const stored = (id: string): MediaItem => {
    const m = repo.getById(id);
    if (!m) throw new Error('missing item');
    return m;
  };
  const FIX = 'Review & Apply Recommended Fix';

  beforeEach(() => {
    localStorage.clear();
    sessionStorage.clear();
    originalFetch = globalThis.fetch;
    fetchSpy = jest.fn();
    globalThis.fetch = fetchSpy as unknown as typeof fetch;
    ai = {
      generateMetadata: jest.fn(),
      evaluateQuality: jest.fn((item, corpus) => realMock.evaluateQuality(item, corpus)),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AI_OPERATIONS_PORT, useValue: ai }] });
    fixture = TestBed.createComponent(QualityReportDrawer);
    repo = TestBed.inject(CatalogueRepositoryService);
    user = TestBed.inject(CurrentUserStore);
    user.setRole('ADMIN');
    evaluated = [];
    closed = 0;
    fixture.componentInstance.evaluated.subscribe((e) => evaluated.push(e));
    fixture.componentInstance.closed.subscribe(() => closed++);
  });

  afterEach(() => {
    globalThis.fetch = originalFetch as typeof fetch;
  });

  it('renders nothing while closed or without an item', async () => {
    fixture.componentRef.setInput('open', false);
    await flush();
    expect(q('aside')).toBeNull();
    await show(null);
    expect(q('aside')).toBeNull();
    expect(ai.evaluateQuality).not.toHaveBeenCalled();
  });

  describe('report', () => {
    it('shows a skeleton while evaluating, then the score ring and five dimensions', async () => {
      let resolve: (r: AiQualityReport) => void = () => undefined;
      ai.evaluateQuality.mockImplementationOnce(() => new Promise<AiQualityReport>((r) => (resolve = r)));
      const item = create();
      await show(item.id);
      expect(q('[data-testid="skeleton"]')).not.toBeNull();
      expect(q('ops-score-ring')).toBeNull();
      resolve(await realMock.evaluateQuality(item, repo.mediaItems() as MediaItem[]));
      await flush();
      expect(q('[data-testid="skeleton"]')).toBeNull();
      expect(q('ops-score-ring')).not.toBeNull();
      expect(root().querySelectorAll('.dimensions li')).toHaveLength(5);
    });

    it('evaluates against the whole catalogue as the corpus and emits the advisory score', async () => {
      const item = create();
      await show(item.id);
      const [passedItem, corpus] = ai.evaluateQuality.mock.calls[0];
      expect(passedItem.id).toBe(item.id);
      expect(corpus.length).toBe(repo.mediaItems().length);
      expect(corpus.some((m) => m.id !== item.id)).toBe(true);
      expect(evaluated).toHaveLength(1);
      expect(evaluated[0].id).toBe(item.id);
      const report = await realMock.evaluateQuality(item, [...repo.mediaItems()]);
      expect(evaluated[0].score).toBe(report.score);
    });

    it('groups issue cards by dimension with a plain-English explanation', async () => {
      const item = create({ posterUrl: '' });
      await show(item.id);
      expect(q('[aria-label="Consistency issues"]')).not.toBeNull();
      expect(q('[aria-label="Completeness issues"]')).not.toBeNull();
      expect(q('[aria-label="Spoilers issues"]')).toBeNull();
      expect(card('consistency', 'ageRating').textContent).toContain('does not fit a G rating');
      expect(card('completeness', 'posterUrl').textContent).toContain('Cards and rows need a poster');
    });

    it('says so when nothing is wrong', async () => {
      const item = create({ ageRating: 'R' });
      await show(item.id);
      expect(q('[data-testid="clean"]')).not.toBeNull();
      expect(root().querySelectorAll('[data-issue]')).toHaveLength(0);
    });

    it('states that the AI score is advisory and separate from readiness', async () => {
      const item = create();
      await show(item.id);
      expect(root().textContent).toContain('advisory');
      expect(root().textContent).toContain('separate from the readiness score (50%)');
    });

    it('names the provider that produced the report, with no fallback note in mock mode', async () => {
      await show(create().id);
      expect(need('[data-testid="mode"]').textContent).toContain('Smart Mock');
      expect(q('[data-testid="fallback"]')).toBeNull();
    });

    it('shows the fallback note when Live BYOK was selected but the mock answered', async () => {
      TestBed.inject(AiConfigStore).save({ provider: 'anthropic', apiKey: 'sk-test-SECRET-1234567890' });
      await show(create().id);
      expect(need('[data-testid="fallback"]').textContent).toContain('local mock');
    });

    it('shows no fallback note for a genuine live report', async () => {
      TestBed.inject(AiConfigStore).save({ provider: 'anthropic', apiKey: 'sk-test-SECRET-1234567890' });
      ai.evaluateQuality.mockImplementationOnce(async (item, corpus) => ({ ...(await realMock.evaluateQuality(item, corpus)), source: 'byok' as const }));
      await show(create().id);
      expect(q('[data-testid="fallback"]')).toBeNull();
      expect(need('[data-testid="mode"]').textContent).toContain('Live BYOK');
    });

    it('makes no network calls in mock mode', async () => {
      await show(create().id);
      expect(fetchSpy).not.toHaveBeenCalled();
    });

    it('closes through the drawer close button', async () => {
      await show(create().id);
      need<HTMLButtonElement>('button[aria-label="Close panel"]').click();
      expect(closed).toBe(1);
    });
  });

  describe('errors', () => {
    it('shows a fixed message, leaks nothing, and recovers on retry', async () => {
      ai.evaluateQuality.mockRejectedValueOnce(new Error('401 sk-test-SECRET-1234567890'));
      const item = create();
      await show(item.id);
      expect(need('[data-testid="error"]').textContent).toContain('Nothing was changed');
      expect(root().textContent).not.toContain('SECRET');
      expect(q('ops-score-ring')).toBeNull();
      await click(btn(root(), 'Try again'));
      expect(q('[data-testid="error"]')).toBeNull();
      expect(q('ops-score-ring')).not.toBeNull();
    });
  });

  describe('Review & Apply Recommended Fix', () => {
    it('offers the button only for issues with an automatic fix; others say a person is needed', async () => {
      const item = create({ posterUrl: '' });
      await show(item.id);
      expect(card('consistency', 'ageRating').textContent).toContain(FIX);
      const poster = card('completeness', 'posterUrl');
      expect(poster.textContent).not.toContain(FIX);
      expect(poster.querySelector('[data-testid="manual"]')?.textContent).toContain('Needs a person');
    });

    it('previews Before and After without changing anything', async () => {
      const item = create();
      await show(item.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      const preview = need('[data-testid="preview"]');
      expect(preview.querySelector('.before')?.textContent).toBe('G');
      expect(preview.querySelector('.after')?.textContent).toBe('R');
      expect(stored(item.id).ageRating).toBe('G');
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(1);
    });

    it('cancelling closes the preview and leaves the item untouched', async () => {
      const item = create();
      const before = stored(item.id);
      await show(item.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      await click(btn(root(), 'Cancel'));
      expect(q('[data-testid="preview"]')).toBeNull();
      expect(stored(item.id)).toEqual(before);
    });

    it('clicking the review button again collapses the preview', async () => {
      await show(create().id);
      const b = btn(card('consistency', 'ageRating'), FIX);
      await click(b);
      await click(b);
      expect(q('[data-testid="preview"]')).toBeNull();
    });

    it('applies only the previewed field, recomputes readiness and re-runs the check', async () => {
      const item = create({ tags: [] });
      const before = stored(item.id);
      await show(item.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      await click(btn(root(), 'Apply fix'));
      const after = stored(item.id);
      expect(after.ageRating).toBe('R');
      expect({ ...after, ageRating: before.ageRating, readinessScore: before.readinessScore, updatedAt: before.updatedAt }).toEqual(before);
      expect(after.readinessScore).toBe(readinessScoreOf(after));
      expect(after.readinessScore).not.toBe(50);
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(2);
      expect(q('[data-issue^="consistency:ageRating:"]')).toBeNull();
      expect(need('[data-testid="notice"]').textContent).toContain('Applied');
      expect(q('[data-testid="preview"]')).toBeNull();
    });

    it('raises the advisory score after a fix', async () => {
      const item = create();
      await show(item.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      await click(btn(root(), 'Apply fix'));
      expect(evaluated).toHaveLength(2);
      expect(evaluated[1].score).toBeGreaterThan(evaluated[0].score);
    });

    it('applies a list fix (missing tags) as a list', async () => {
      const item = create({ tags: [], ageRating: 'R' });
      await show(item.id);
      await click(btn(card('completeness', 'tags'), FIX));
      expect(need('[data-testid="preview"]').querySelectorAll('.after-side .chip').length).toBeGreaterThan(0);
      await click(btn(root(), 'Apply fix'));
      expect(stored(item.id).tags.length).toBeGreaterThan(0);
      expect(stored(item.id).readinessScore).toBe(100);
    });

    it('applies a spoiler fix that removes only the spoiling sentence', async () => {
      const item = create({
        ageRating: 'R',
        longSynopsis: 'A ghost haunts the old manor as the guests barricade every door. The butler is revealed to be the killer. Dawn is a long way off for the frightened family.',
      });
      await show(item.id);
      await click(btn(card('spoiler', 'longSynopsis'), FIX));
      await click(btn(root(), 'Apply fix'));
      expect(stored(item.id).longSynopsis).toBe('A ghost haunts the old manor as the guests barricade every door. Dawn is a long way off for the frightened family.');
      expect(q('[data-issue^="spoiler:"]')).toBeNull();
    });

    it('treats an unusable live fix (age rating not in the catalogue list) as manual', async () => {
      const item = create();
      ai.evaluateQuality.mockImplementationOnce(async (it, corpus) => {
        const r = await realMock.evaluateQuality(it, corpus);
        return { ...r, recommendedFixes: r.recommendedFixes.map((f) => (f.field === 'ageRating' ? { ...f, suggestedValue: '16+' } : f)) };
      });
      await show(item.id);
      const c = card('consistency', 'ageRating');
      expect(c.textContent).not.toContain(FIX);
      expect(c.querySelector('[data-testid="manual"]')).not.toBeNull();
    });

    it('treats a fix whose value has the wrong shape for its field as manual', async () => {
      const item = create();
      ai.evaluateQuality.mockImplementationOnce(async (it, corpus) => {
        const r = await realMock.evaluateQuality(it, corpus);
        return { ...r, recommendedFixes: r.recommendedFixes.map((f) => (f.field === 'ageRating' ? { ...f, suggestedValue: ['R'] } : f)) };
      });
      await show(item.id);
      expect(card('consistency', 'ageRating').textContent).not.toContain(FIX);
    });
  });

  describe('permissions', () => {
    it('disables the fix and explains why when the role cannot edit the state', async () => {
      const item = create();
      user.setRole('ADMIN');
      repo.transition(item.id, 'IN_REVIEW', {});
      repo.transition(item.id, 'PUBLISHED', { overrideGate: true, note: 'override for test' });
      expect(stored(item.id).workflowState).toBe('PUBLISHED');
      await show(item.id, 'EDITOR');
      const b = btn(card('consistency', 'ageRating'), FIX);
      expect(b.disabled).toBe(true);
      expect(b.getAttribute('title')).toContain('cannot edit');
      expect(need('[data-testid="locked"]').textContent).toContain('Fixes can be reviewed but not applied');
      b.click();
      await flush();
      expect(q('[data-testid="preview"]')).toBeNull();
      expect(stored(item.id).ageRating).toBe('G');
    });

    it('lets a role that may edit the state apply the fix', async () => {
      const item = create();
      await show(item.id, 'EDITOR');
      expect(btn(card('consistency', 'ageRating'), FIX).disabled).toBe(false);
      expect(q('[data-testid="locked"]')).toBeNull();
    });

    it('shows the service-layer denial instead of failing silently', async () => {
      const item = create();
      await show(item.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      jest.spyOn(repo, 'update').mockImplementation(() => {
        throw new PermissionDeniedError('Role ADMIN may not edit this content');
      });
      await click(btn(root(), 'Apply fix'));
      expect(need('[data-testid="notice"]').textContent).toContain('may not edit this content');
      expect(stored(item.id).ageRating).toBe('G');
    });

    it('shows a generic message for an unexpected failure', async () => {
      const item = create();
      await show(item.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      jest.spyOn(repo, 'update').mockImplementation(() => {
        throw new Error('db exploded sk-test-SECRET-1234567890');
      });
      await click(btn(root(), 'Apply fix'));
      expect(need('[data-testid="notice"]').textContent).toContain('could not be applied');
      expect(root().textContent).not.toContain('SECRET');
    });
  });

  describe('stale responses', () => {
    const deferred = (): { promise: Promise<AiQualityReport>; resolve: (r: AiQualityReport) => void } => {
      let resolve: (r: AiQualityReport) => void = () => undefined;
      const promise = new Promise<AiQualityReport>((r) => (resolve = r));
      return { promise, resolve };
    };

    it('discards a slow report for the previous item when another item is selected', async () => {
      const a = create({ title: 'Alpha Film' });
      const b = create({ title: 'Beta Film', ageRating: 'R', ...LIGHTHOUSE });
      const slow = deferred();
      ai.evaluateQuality.mockImplementationOnce(() => slow.promise);
      await show(a.id);
      fixture.componentRef.setInput('itemId', b.id);
      await flush();
      expect(need('aside').textContent).toContain('Beta Film');
      expect(q('[data-testid="clean"]')).not.toBeNull();
      slow.resolve(await realMock.evaluateQuality(a, [...repo.mediaItems()]));
      await flush();
      expect(q('[data-testid="clean"]')).not.toBeNull();
      expect(q('[data-issue]')).toBeNull();
      expect(evaluated.map((e) => e.id)).toEqual([b.id]);
    });

    it('discards a slow report that arrives after the drawer closed', async () => {
      const a = create();
      const slow = deferred();
      ai.evaluateQuality.mockImplementationOnce(() => slow.promise);
      await show(a.id);
      fixture.componentRef.setInput('open', false);
      await flush();
      slow.resolve(await realMock.evaluateQuality(a, [...repo.mediaItems()]));
      await flush();
      expect(evaluated).toEqual([]);
      expect(q('aside')).toBeNull();
      // Reopening starts from a clean evaluation, not the discarded reply.
      fixture.componentRef.setInput('open', true);
      await flush();
      expect(ai.evaluateQuality).toHaveBeenCalledTimes(2);
      expect(evaluated).toHaveLength(1);
    });

    it('discards a slow failure for the previous item', async () => {
      const a = create({ title: 'Alpha Film' });
      const b = create({ title: 'Beta Film', ageRating: 'R', ...LIGHTHOUSE });
      let reject: (e: Error) => void = () => undefined;
      ai.evaluateQuality.mockImplementationOnce(() => new Promise<AiQualityReport>((_res, rej) => (reject = rej)));
      await show(a.id);
      fixture.componentRef.setInput('itemId', b.id);
      await flush();
      reject(new Error('late'));
      await flush();
      expect(q('[data-testid="error"]')).toBeNull();
      expect(q('[data-testid="clean"]')).not.toBeNull();
    });

    it('clears the previous report and any open preview when the item changes', async () => {
      const a = create({ title: 'Alpha Film' });
      const b = create({ title: 'Beta Film' });
      await show(a.id);
      await click(btn(card('consistency', 'ageRating'), FIX));
      expect(q('[data-testid="preview"]')).not.toBeNull();
      const slow = deferred();
      ai.evaluateQuality.mockImplementationOnce(() => slow.promise);
      fixture.componentRef.setInput('itemId', b.id);
      await flush();
      expect(q('[data-testid="preview"]')).toBeNull();
      expect(q('[data-testid="skeleton"]')).not.toBeNull();
    });
  });

  it('scores consistently with the shared rubric', async () => {
    const item = create();
    await show(item.id);
    const report = await realMock.evaluateQuality(item, [...repo.mediaItems()]);
    expect(report.score).toBe(scoreIssues(report.issues).score);
  });
});
