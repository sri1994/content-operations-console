import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AiMetadataCurrent, AiMetadataPatch, AiMetadataSuggestion } from '@ops/shared/domain';
import { AiGenerateRequest, UiAiMetadataPanelComponent } from './ai-metadata-panel';

const CURRENT: AiMetadataCurrent = {
  shortSynopsis: 'Old short.',
  longSynopsis: 'Old long.',
  genres: ['Drama'],
  subgenres: [],
  tags: ['keep'],
  keywords: [],
  highlights: [],
  ageRating: 'PG',
};

const SUGGESTION: AiMetadataSuggestion = {
  shortSynopsis: 'New short.',
  longSynopsis: 'New long.',
  genres: ['Western', 'Drama'],
  subgenres: ['Frontier'],
  tags: ['keep'], // unchanged
  keywords: ['sheriff'],
  highlights: ['Great finale'],
  ageRating: 'PG-13',
  rationale: 'Because.',
  confidence: 0.72,
  source: 'mock',
};

describe('UiAiMetadataPanelComponent', () => {
  let fixture: ComponentFixture<UiAiMetadataPanelComponent>;
  let applied: AiMetadataPatch[];
  let requests: AiGenerateRequest[];

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T => {
    const el = root().querySelector<T>(sel);
    if (!el) throw new Error(`missing ${sel}`);
    return el;
  };
  const row = (key: string): HTMLElement => q(`tr[data-field="${key}"]`);
  const btn = (scope: ParentNode, label: string): HTMLButtonElement => {
    const b = Array.from(scope.querySelectorAll('button')).find(
      (x) => x.textContent?.trim() === label || x.getAttribute('aria-label') === label,
    );
    if (!b) throw new Error(`no button ${label}`);
    return b;
  };
  const click = async (b: HTMLElement): Promise<void> => {
    b.click();
    await fixture.whenStable();
  };
  const set = async (inputs: Record<string, unknown>): Promise<void> => {
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    await fixture.whenStable();
  };
  const ready = (over: Record<string, unknown> = {}): Promise<void> =>
    set({ title: 'Dust Rider', current: CURRENT, status: 'ready', suggestion: SUGGESTION, ageRatings: ['G', 'PG', 'PG-13', 'R'], ...over });
  const applyBtn = (): HTMLButtonElement => btn(root(), 'Apply selected to draft (' + root().querySelector('.foot .primary')?.textContent?.match(/\((\d+)\)/)?.[1] + ')');

  beforeEach(() => {
    fixture = TestBed.createComponent(UiAiMetadataPanelComponent);
    applied = [];
    requests = [];
    fixture.componentInstance.applied.subscribe((p) => applied.push(p));
    fixture.componentInstance.generate.subscribe((r) => requests.push(r));
  });

  describe('seed form and mode', () => {
    it('shows the title and the active AI mode', async () => {
      await set({ title: 'Dust Rider', mode: 'mock' });
      expect(q('[data-testid="title"]').textContent).toContain('Dust Rider');
      expect(q('[data-testid="mode"]').textContent).toContain('Smart Mock');
      await set({ mode: 'byok' });
      expect(q('[data-testid="mode"]').textContent).toContain('Live BYOK');
    });

    it('emits notes and tone when generating', async () => {
      await set({ title: 'T' });
      const notes = q<HTMLTextAreaElement>('textarea');
      notes.value = '  a lone sheriff  ';
      notes.dispatchEvent(new Event('input'));
      const tone = q<HTMLSelectElement>('select');
      tone.value = 'dramatic';
      tone.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      await click(btn(root(), 'Generate suggestions'));
      expect(requests).toEqual([{ notes: 'a lone sheriff', tone: 'dramatic' }]);
    });

    it('defaults to a neutral tone and ignores an unknown tone value', async () => {
      await set({});
      const tone = q<HTMLSelectElement>('select');
      tone.dispatchEvent(new Event('change'));
      await click(btn(root(), 'Generate suggestions'));
      expect(requests[0].tone).toBe('neutral');
    });

    it('offers Regenerate once a suggestion exists', async () => {
      await ready();
      expect(btn(root(), 'Regenerate')).toBeTruthy();
    });

    it('does not generate when disabled', async () => {
      await set({ disabled: true });
      expect(btn(root(), 'Generate suggestions').disabled).toBe(true);
    });
  });

  describe('loading, error and fallback states', () => {
    it('shows a skeleton and blocks generating while loading', async () => {
      await set({ status: 'loading', suggestion: null });
      expect(root().querySelector('[data-testid="skeleton"]')).not.toBeNull();
      expect(root().querySelector('table')).toBeNull();
      expect(q('section').getAttribute('aria-busy')).toBe('true');
      const b = btn(root(), 'Generating…');
      expect(b.disabled).toBe(true);
    });

    it('shows the error and no comparison, keeping the message', async () => {
      await set({ status: 'error', errorMessage: 'Boom', suggestion: null });
      expect(q('[data-testid="error"]').textContent).toContain('Boom');
      expect(root().querySelector('table')).toBeNull();
      expect(root().querySelector('[data-testid="skeleton"]')).toBeNull();
    });

    it('uses a default error message when none is given', async () => {
      await set({ status: 'error', suggestion: null });
      expect(q('[data-testid="error"]').textContent).toContain('Your draft was not changed');
    });

    it('notes a fallback when live BYOK was chosen but the mock answered', async () => {
      await ready({ mode: 'byok' });
      expect(q('[data-testid="fallback"]').textContent).toContain('local mock');
    });

    it('shows no fallback note for a live answer or in mock mode', async () => {
      await ready({ mode: 'byok', suggestion: { ...SUGGESTION, source: 'byok' } });
      expect(root().querySelector('[data-testid="fallback"]')).toBeNull();
      await ready({ mode: 'mock' });
      expect(root().querySelector('[data-testid="fallback"]')).toBeNull();
    });
  });

  describe('comparison', () => {
    it('lists all eight fields with current and suggested values', async () => {
      await ready();
      expect(root().querySelectorAll('tbody tr')).toHaveLength(8);
      expect(row('shortSynopsis').textContent).toContain('Old short.');
      expect(row('shortSynopsis').textContent).toContain('New short.');
      expect(row('genres').textContent).toContain('Western');
      expect(row('subgenres').textContent).toContain('Empty');
      expect(root().textContent).toContain('Because.');
      expect(root().textContent).toContain('Confidence 72%');
    });

    it('marks an unchanged field and offers no controls for it', async () => {
      await ready();
      expect(row('tags').getAttribute('data-status')).toBe('unchanged');
      expect(row('tags').querySelectorAll('button')).toHaveLength(0);
      expect(root().textContent).toContain('7 field(s) differ');
    });

    it('treats missing current values as empty', async () => {
      await ready({ current: {} });
      expect(row('longSynopsis').querySelector('.empty')).not.toBeNull();
    });
  });

  describe('partial acceptance', () => {
    it('applies only accepted fields, leaving pending and rejected ones out', async () => {
      await ready();
      await click(btn(row('shortSynopsis'), 'Accept Short synopsis'));
      await click(btn(row('ageRating'), 'Accept Age rating'));
      await click(btn(row('genres'), 'Reject Genres'));
      expect(row('shortSynopsis').getAttribute('data-status')).toBe('accepted');
      expect(row('genres').getAttribute('data-status')).toBe('rejected');
      expect(row('keywords').getAttribute('data-status')).toBe('pending');
      await click(btn(root(), 'Apply selected to draft (2)'));
      expect(applied).toEqual([{ shortSynopsis: 'New short.', ageRating: 'PG-13' }]);
      const keys = Object.keys(applied[0]);
      expect(keys).not.toContain('genres');
      expect(keys).not.toContain('keywords');
      expect(keys).not.toContain('tags');
    });

    it('toggles a decision back to pending on a second click', async () => {
      await ready();
      await click(btn(row('keywords'), 'Accept Keywords'));
      await click(btn(row('keywords'), 'Accept Keywords'));
      expect(row('keywords').getAttribute('data-status')).toBe('pending');
      expect(applyBtn().disabled).toBe(true);
    });

    it('lets a rejected field be accepted instead', async () => {
      await ready();
      await click(btn(row('highlights'), 'Reject Content highlights'));
      await click(btn(row('highlights'), 'Accept Content highlights'));
      await click(btn(root(), 'Apply selected to draft (1)'));
      expect(applied).toEqual([{ highlights: ['Great finale'] }]);
    });

    it('disables Apply until something is selected and does not emit', async () => {
      await ready();
      const b = btn(root(), 'Apply selected to draft (0)');
      expect(b.disabled).toBe(true);
      b.click();
      expect(applied).toEqual([]);
    });

    it('spends the decisions after applying', async () => {
      await ready();
      await click(btn(row('shortSynopsis'), 'Accept Short synopsis'));
      await click(btn(root(), 'Apply selected to draft (1)'));
      expect(row('shortSynopsis').getAttribute('data-status')).toBe('pending');
      expect(btn(root(), 'Apply selected to draft (0)').disabled).toBe(true);
    });

    it('drops a field from the diff once the host current value matches the suggestion', async () => {
      await ready();
      await click(btn(row('shortSynopsis'), 'Accept Short synopsis'));
      await click(btn(root(), 'Apply selected to draft (1)'));
      await set({ current: { ...CURRENT, shortSynopsis: 'New short.' } });
      expect(row('shortSynopsis').getAttribute('data-status')).toBe('unchanged');
      expect(root().textContent).toContain('6 field(s) differ');
    });
  });

  describe('inline edit before apply', () => {
    it('applies the edited text instead of the suggestion', async () => {
      await ready();
      await click(btn(row('shortSynopsis'), 'Edit Short synopsis'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Short synopsis"]');
      expect(area.value).toBe('New short.');
      area.value = '  My own short.  ';
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(btn(row('shortSynopsis'), 'Save edit'));
      expect(row('shortSynopsis').getAttribute('data-status')).toBe('edited');
      expect(row('shortSynopsis').textContent).toContain('My own short.');
      await click(btn(root(), 'Apply selected to draft (1)'));
      expect(applied).toEqual([{ shortSynopsis: 'My own short.' }]);
    });

    it('edits lists one item per line, trimming and de-duplicating', async () => {
      await ready();
      await click(btn(row('genres'), 'Edit Genres'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Genres"]');
      expect(area.value).toBe('Western\nDrama');
      area.value = ' Comedy \n\nComedy\nDrama, Noir';
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(btn(row('genres'), 'Save edit'));
      await click(btn(root(), 'Apply selected to draft (1)'));
      expect(applied).toEqual([{ genres: ['Comedy', 'Drama', 'Noir'] }]);
    });

    it('edits the age rating with a select, including an off-list suggestion', async () => {
      await ready({ suggestion: { ...SUGGESTION, ageRating: '16+' } });
      await click(btn(row('ageRating'), 'Edit Age rating'));
      const select = q<HTMLSelectElement>('select[aria-label="Edit Age rating"]');
      expect(Array.from(select.options).map((o) => o.value)).toEqual(['', 'G', 'PG', 'PG-13', 'R', '16+']);
      select.value = 'R';
      select.dispatchEvent(new Event('change'));
      await fixture.whenStable();
      await click(btn(row('ageRating'), 'Save edit'));
      await click(btn(root(), 'Apply selected to draft (1)'));
      expect(applied).toEqual([{ ageRating: 'R' }]);
    });

    it('discards the edit on cancel and leaves the field pending', async () => {
      await ready();
      await click(btn(row('keywords'), 'Edit Keywords'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Keywords"]');
      area.value = 'changed';
      area.dispatchEvent(new Event('input'));
      await click(btn(row('keywords'), 'Cancel'));
      expect(root().querySelector('textarea[aria-label="Edit Keywords"]')).toBeNull();
      expect(row('keywords').getAttribute('data-status')).toBe('pending');
      expect(row('keywords').textContent).toContain('sheriff');
    });

    it('ignores an edit that is emptied, so nothing is applied for that field', async () => {
      await ready();
      await click(btn(row('keywords'), 'Edit Keywords'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Keywords"]');
      area.value = '  \n ';
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(btn(row('keywords'), 'Save edit'));
      expect(btn(root(), 'Apply selected to draft (0)').disabled).toBe(true);
    });

    it('re-editing starts from the previous edit', async () => {
      await ready();
      await click(btn(row('longSynopsis'), 'Edit Long synopsis'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Long synopsis"]');
      area.value = 'Edited long.';
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(btn(row('longSynopsis'), 'Save edit'));
      await click(btn(row('longSynopsis'), 'Edit Long synopsis'));
      expect(q<HTMLTextAreaElement>('textarea[aria-label="Edit Long synopsis"]').value).toBe('Edited long.');
    });

    it('accepting an edited field again applies the original suggestion', async () => {
      await ready();
      await click(btn(row('longSynopsis'), 'Edit Long synopsis'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Long synopsis"]');
      area.value = 'Edited long.';
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(btn(row('longSynopsis'), 'Save edit'));
      await click(btn(row('longSynopsis'), 'Accept Long synopsis'));
      await click(btn(root(), 'Apply selected to draft (1)'));
      expect(applied).toEqual([{ longSynopsis: 'New long.' }]);
    });
  });

  describe('Accept all changed and Reset', () => {
    it('accepts every changed field but not the unchanged one', async () => {
      await ready();
      await click(btn(root(), 'Accept all changed'));
      expect(btn(root(), 'Apply selected to draft (7)')).toBeTruthy();
      expect(row('tags').getAttribute('data-status')).toBe('unchanged');
      await click(btn(root(), 'Apply selected to draft (7)'));
      expect(Object.keys(applied[0]).sort()).toEqual(
        ['ageRating', 'genres', 'highlights', 'keywords', 'longSynopsis', 'shortSynopsis', 'subgenres'],
      );
    });

    it('overrides rejections but keeps deliberate edits', async () => {
      await ready();
      await click(btn(row('genres'), 'Reject Genres'));
      await click(btn(row('shortSynopsis'), 'Edit Short synopsis'));
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Short synopsis"]');
      area.value = 'Mine.';
      area.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      await click(btn(row('shortSynopsis'), 'Save edit'));
      await click(btn(root(), 'Accept all changed'));
      expect(row('genres').getAttribute('data-status')).toBe('accepted');
      expect(row('shortSynopsis').getAttribute('data-status')).toBe('edited');
      await click(btn(root(), 'Apply selected to draft (7)'));
      expect(applied[0].shortSynopsis).toBe('Mine.');
    });

    it('Reset clears every decision and any open edit', async () => {
      await ready();
      await click(btn(root(), 'Accept all changed'));
      await click(btn(row('keywords'), 'Edit Keywords'));
      await click(btn(root(), 'Reset'));
      expect(root().querySelector('textarea[aria-label="Edit Keywords"]')).toBeNull();
      expect(btn(root(), 'Apply selected to draft (0)').disabled).toBe(true);
      expect(row('genres').getAttribute('data-status')).toBe('pending');
    });

    it('Accept all changed is disabled when nothing differs', async () => {
      await ready({ current: { ...CURRENT, ...SUGGESTION } });
      expect(btn(root(), 'Accept all changed').disabled).toBe(true);
    });
  });

  describe('new suggestion and read-only host', () => {
    it('starts a clean review when a new suggestion arrives', async () => {
      await ready();
      await click(btn(root(), 'Accept all changed'));
      await set({ suggestion: { ...SUGGESTION, shortSynopsis: 'Another short.' } });
      expect(row('shortSynopsis').getAttribute('data-status')).toBe('pending');
      expect(btn(root(), 'Apply selected to draft (0)').disabled).toBe(true);
    });

    it('drops the comparison when the suggestion is cleared', async () => {
      await ready();
      await set({ suggestion: null, status: 'idle' });
      expect(root().querySelector('table')).toBeNull();
    });

    it('cannot decide, edit or apply when disabled', async () => {
      await ready({ disabled: true });
      expect(btn(row('genres'), 'Accept Genres').disabled).toBe(true);
      expect(btn(row('genres'), 'Edit Genres').disabled).toBe(true);
      expect(btn(root(), 'Accept all changed').disabled).toBe(true);
      expect(btn(root(), 'Apply selected to draft (0)').disabled).toBe(true);
    });
  });
});
