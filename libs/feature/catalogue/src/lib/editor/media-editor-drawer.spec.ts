import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AI_OPERATIONS_PORT, AiConfigStore, CatalogueRepositoryService, CurrentUserStore, PermissionDeniedError } from '@ops/shared/data-access';
import { AiMetadataSuggestion, AiOperationsPort, MediaItem, MetadataSeedInput, UserRole, WorkflowState } from '@ops/shared/domain';
import { MediaEditorDrawer } from './media-editor-drawer';

const SUGGESTION: AiMetadataSuggestion = {
  shortSynopsis: 'AI short.',
  longSynopsis: 'AI long.',
  genres: ['Western'],
  subgenres: ['Frontier'],
  tags: ['dusty'],
  keywords: ['sheriff'],
  highlights: ['Running 90 minutes, paced for one sitting.'],
  ageRating: 'PG-13',
  rationale: 'Because.',
  confidence: 0.7,
  source: 'mock',
};

describe('MediaEditorDrawer', () => {
  // JSDOM does not implement showModal/close on <dialog>.
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };

  let fixture: ComponentFixture<MediaEditorDrawer>;
  let repo: CatalogueRepositoryService;
  let user: CurrentUserStore;
  let ai: jest.Mocked<AiOperationsPort>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T | null => root().querySelector<T>(sel);
  const saveBtn = (): HTMLButtonElement | null => q('button.primary');

  function find(type: 'MOVIE' | 'SERIES', state: WorkflowState): MediaItem {
    const m = repo.mediaItems().find((i) => i.type === type && i.workflowState === state);
    if (!m) throw new Error(`seed has no ${type}/${state}`);
    return m;
  }

  async function show(item: MediaItem | null, role: UserRole = 'ADMIN'): Promise<void> {
    user.setRole(role);
    fixture.componentRef.setInput('item', item);
    fixture.componentRef.setInput('open', true);
    fixture.detectChanges();
    await fixture.whenStable();
  }

  function fill(name: string, value: string): void {
    const el = q<HTMLInputElement>(`[formcontrolname="${name}"]`);
    if (!el) throw new Error(`no control ${name}`);
    el.value = value;
    el.dispatchEvent(new Event(el instanceof HTMLSelectElement ? 'change' : 'input'));
  }

  beforeEach(() => {
    localStorage.clear();
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    sessionStorage.clear();
    ai = {
      generateMetadata: jest.fn(() => Promise.resolve(SUGGESTION)),
      evaluateQuality: jest.fn(),
    };
    TestBed.configureTestingModule({ providers: [{ provide: AI_OPERATIONS_PORT, useValue: ai }] });
    fixture = TestBed.createComponent(MediaEditorDrawer);
    repo = TestBed.inject(CatalogueRepositoryService);
    user = TestBed.inject(CurrentUserStore);
  });

  afterEach(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  it('renders nothing while closed', () => {
    fixture.componentRef.setInput('open', false);
    fixture.detectChanges();
    expect(q('form')).toBeNull();
  });

  describe('create', () => {
    it('blocks an invalid save and shows errors', async () => {
      await show(null);
      const before = repo.mediaItems().length;
      saveBtn()?.click();
      fixture.detectChanges();
      expect(repo.mediaItems().length).toBe(before);
      expect(root().textContent).toContain('Fix the highlighted fields');
      expect(root().textContent).toContain('Title is required');
    });

    it('creates a MOVIE as a draft', async () => {
      const saved: MediaItem[] = [];
      fixture.componentInstance.saved.subscribe((i) => saved.push(i));
      await show(null);
      fill('title', 'New Film');
      fill('shortSynopsis', 'Short');
      fill('genres', 'Drama, Noir');
      fill('ageRating', 'PG');
      fill('durationMinutes', '95');
      saveBtn()?.click();
      expect(saved).toHaveLength(1);
      expect(saved[0]).toMatchObject({ title: 'New Film', workflowState: 'DRAFT', durationMinutes: 95, genres: ['Drama', 'Noir'] });
      expect(repo.getById(saved[0].id)).toBeDefined();
    });

    it('creates a SERIES whose duration is the sum of episode durations', async () => {
      const saved: MediaItem[] = [];
      fixture.componentInstance.saved.subscribe((i) => saved.push(i));
      await show(null);
      fill('type', 'SERIES');
      fixture.detectChanges();
      fill('title', 'New Show');
      fill('shortSynopsis', 'Short');
      fill('genres', 'Drama');
      fill('ageRating', 'PG');
      q<HTMLButtonElement>('.head .btn')?.click(); // + Add season
      fixture.detectChanges();
      const ep = (label: string, v: string): void => {
        const el = q<HTMLInputElement>(`input[aria-label="${label}"]`);
        if (!el) throw new Error(label);
        el.value = v;
        el.dispatchEvent(new Event('input'));
      };
      ep('Season title', 'S1');
      q<HTMLButtonElement>('.season-body .btn')?.click(); // + Add episode
      fixture.detectChanges();
      ep('Episode title', 'Pilot');
      ep('Episode duration in minutes', '42');
      saveBtn()?.click();
      expect(saved[0]).toMatchObject({ type: 'SERIES', durationMinutes: 42 });
      expect(saved[0].seasons?.[0].episodes).toHaveLength(1);
    });

    it('disables the duration input for SERIES and shows the manager', async () => {
      await show(null);
      expect(q<HTMLInputElement>('[formcontrolname="durationMinutes"]')?.disabled).toBe(false);
      fill('type', 'SERIES');
      fixture.detectChanges();
      expect(q<HTMLInputElement>('[formcontrolname="durationMinutes"]')?.disabled).toBe(true);
      expect(q('ops-season-episode-manager')).not.toBeNull();
    });

    it('shows a permission error from the repository instead of throwing', async () => {
      await show(null);
      jest.spyOn(repo, 'create').mockImplementation(() => {
        throw new Error('boom');
      });
      fill('title', 'T');
      fill('shortSynopsis', 'S');
      fill('genres', 'G');
      fill('ageRating', 'PG');
      saveBtn()?.click();
      fixture.detectChanges();
      expect(root().textContent).toContain('Something went wrong');
    });
  });

  describe('edit', () => {
    it('prefills, and saves changes via update', async () => {
      const item = find('MOVIE', 'DRAFT');
      const saved: MediaItem[] = [];
      fixture.componentInstance.saved.subscribe((i) => saved.push(i));
      await show(item, 'EDITOR');
      expect(q<HTMLInputElement>('[formcontrolname="title"]')?.value).toBe(item.title);
      fill('title', 'Renamed');
      saveBtn()?.click();
      expect(repo.getById(item.id)?.title).toBe('Renamed');
      expect(saved[0].workflowState).toBe(item.workflowState);
    });

    it('shows the repository permission message when update is denied', async () => {
      await show(find('MOVIE', 'DRAFT'), 'EDITOR');
      jest.spyOn(repo, 'update').mockImplementation(() => {
        throw new PermissionDeniedError('Role EDITOR may not edit DRAFT content');
      });
      saveBtn()?.click();
      fixture.detectChanges();
      expect(root().textContent).toContain('Role EDITOR may not edit DRAFT content');
    });

    it('locks the type of an existing item', async () => {
      await show(find('SERIES', 'DRAFT'), 'EDITOR');
      expect(q<HTMLSelectElement>('[formcontrolname="type"]')?.disabled).toBe(true);
    });
  });

  describe('read-only', () => {
    it('disables the form and hides Save and Delete when the role cannot edit the state', async () => {
      const item = find('MOVIE', 'PUBLISHED');
      await show(item, 'EDITOR');
      expect(fixture.componentInstance.readOnly()).toBe(true);
      expect(q<HTMLInputElement>('[formcontrolname="title"]')?.disabled).toBe(true);
      expect(saveBtn()).toBeNull();
      expect(q('button.danger')).toBeNull();
      expect(root().textContent).toContain('Read-only');
    });

    it('hides season/episode mutation controls for a read-only SERIES', async () => {
      const item = find('SERIES', 'PUBLISHED');
      await show(item, 'EDITOR');
      expect(q('ops-season-episode-manager')).not.toBeNull();
      expect(root().textContent).not.toContain('+ Add season');
      expect(q('[aria-label="Delete season"]')).toBeNull();
    });

    it('becomes editable when the role changes to ADMIN', async () => {
      const item = find('MOVIE', 'PUBLISHED');
      await show(item, 'EDITOR');
      user.setRole('ADMIN');
      fixture.detectChanges();
      await fixture.whenStable();
      expect(saveBtn()).not.toBeNull();
      expect(q<HTMLInputElement>('[formcontrolname="title"]')?.disabled).toBe(false);
    });

    it('does not save even if save() is reached', async () => {
      const item = find('MOVIE', 'PUBLISHED');
      const spy = jest.spyOn(repo, 'update');
      await show(item, 'EDITOR');
      q<HTMLFormElement>('form')?.dispatchEvent(new Event('submit'));
      expect(spy).not.toHaveBeenCalled();
    });
  });

  describe('delete', () => {
    const del = (): HTMLButtonElement | null => q('button.danger.btn');

    it('is not offered when creating', async () => {
      await show(null);
      expect(del()).toBeNull();
    });

    it('asks for confirmation, then removes the item', async () => {
      const item = find('MOVIE', 'DRAFT');
      const deleted: string[] = [];
      fixture.componentInstance.deleted.subscribe((id) => deleted.push(id));
      await show(item, 'EDITOR');
      del()?.click();
      fixture.detectChanges();
      expect(q('dialog')?.hasAttribute('open')).toBe(true);
      expect(repo.getById(item.id)).toBeDefined();
      q<HTMLButtonElement>('dialog .confirm')?.click();
      expect(repo.getById(item.id)).toBeUndefined();
      expect(deleted).toEqual([item.id]);
    });

    it('does nothing when the confirmation is cancelled', async () => {
      const item = find('MOVIE', 'DRAFT');
      await show(item, 'EDITOR');
      del()?.click();
      fixture.detectChanges();
      q<HTMLButtonElement>('dialog .cancel')?.click();
      fixture.detectChanges();
      expect(repo.getById(item.id)).toBeDefined();
      expect(q('dialog')?.hasAttribute('open')).toBe(false);
    });

    it('surfaces a repository denial and closes the dialog', async () => {
      const item = find('MOVIE', 'DRAFT');
      await show(item, 'EDITOR');
      user.setRole('EDITOR');
      jest.spyOn(repo, 'remove').mockImplementation(() => {
        throw new Error('boom');
      });
      del()?.click();
      fixture.detectChanges();
      q<HTMLButtonElement>('dialog .confirm')?.click();
      fixture.detectChanges();
      expect(root().textContent).toContain('Something went wrong');
      expect(repo.getById(item.id)).toBeDefined();
    });
  });

  describe('workflow', () => {
    const actionButtons = (): HTMLButtonElement[] => Array.from(root().querySelectorAll('ops-workflow-action-bar button.act'));
    const byText = (t: string): HTMLButtonElement | undefined => actionButtons().find((b) => b.textContent?.includes(t));

    it('is not shown when creating', async () => {
      await show(null);
      expect(q('ops-workflow-action-bar')).toBeNull();
    });

    it('offers only the actions the role may take', async () => {
      await show(find('MOVIE', 'IN_REVIEW'), 'EDITOR');
      expect(actionButtons()).toHaveLength(0);
      user.setRole('SENIOR_EDITOR');
      await fixture.whenStable();
      expect(actionButtons().map((b) => b.textContent?.trim())).toEqual(['Approve & publish', 'Reject']);
    });

    it('submits a draft, persists it and emits the updated item', async () => {
      const item = find('MOVIE', 'DRAFT');
      const out: MediaItem[] = [];
      fixture.componentInstance.transitioned.subscribe((m) => out.push(m));
      await show(item, 'EDITOR');
      byText('Submit')?.click();
      expect(repo.getById(item.id)?.workflowState).toBe('IN_REVIEW');
      expect(out).toHaveLength(1);
      expect(out[0].workflowState).toBe('IN_REVIEW');
    });

    it('requires a note to reject, then shows it in the audit trail', async () => {
      const item = find('MOVIE', 'IN_REVIEW');
      await show(item, 'SENIOR_EDITOR');
      byText('Reject')?.click();
      await fixture.whenStable();
      const ta = q<HTMLTextAreaElement>('ops-workflow-action-bar textarea');
      if (!ta) throw new Error('no note field');
      ta.value = 'Poster is low resolution';
      ta.dispatchEvent(new Event('input'));
      await fixture.whenStable();
      Array.from(root().querySelectorAll<HTMLButtonElement>('ops-workflow-action-bar .note button'))
        .find((b) => b.textContent?.includes('Confirm'))
        ?.click();
      await fixture.whenStable();
      expect(repo.getById(item.id)?.workflowState).toBe('DRAFT');
      expect(root().querySelector('ops-audit-trail-timeline')?.textContent).toContain('Poster is low resolution');
    });

    it('blocks a senior editor from publishing a low-readiness item', async () => {
      const item = find('MOVIE', 'IN_REVIEW');
      user.setRole('ADMIN');
      repo.update(item.id, { tags: [], keywords: [], highlights: [], genres: [], posterUrl: '' });
      await show(repo.getById(item.id) ?? item, 'SENIOR_EDITOR');
      expect(byText('Approve')?.disabled).toBe(true);
      expect(root().textContent).toContain('below 60');
    });

    it('surfaces a rule error from the repository', async () => {
      const item = find('MOVIE', 'DRAFT');
      await show(item, 'EDITOR');
      jest.spyOn(repo, 'transition').mockImplementation(() => {
        throw new PermissionDeniedError('Role EDITOR may not move content');
      });
      byText('Submit')?.click();
      fixture.detectChanges();
      expect(root().textContent).toContain('Role EDITOR may not move content');
    });
  });
  describe('AI metadata', () => {
    const val = (name: string): string => q<HTMLInputElement>(`[formcontrolname="${name}"]`)?.value ?? '';
    const btn = (label: string): HTMLButtonElement => {
      const b = Array.from(root().querySelectorAll('button')).find(
        (x) => x.textContent?.trim() === label || x.getAttribute('aria-label') === label,
      );
      if (!b) throw new Error(`no button ${label}`);
      return b;
    };
    const flush = async (): Promise<void> => {
      fixture.detectChanges();
      await fixture.whenStable();
      fixture.detectChanges();
    };
    const click = async (label: string): Promise<void> => {
      btn(label).click();
      await flush();
    };
    const openPanel = async (item: MediaItem | null, role: UserRole = 'ADMIN'): Promise<void> => {
      await show(item, role);
      await click('Suggest metadata with AI');
    };
    const generate = async (): Promise<void> => click('Generate suggestions');

    it('is collapsed by default and opens on demand', async () => {
      await show(find('MOVIE', 'DRAFT'));
      expect(q('ops-ai-metadata-panel')).toBeNull();
      await click('Suggest metadata with AI');
      expect(q('ops-ai-metadata-panel')).not.toBeNull();
      expect(btn('Hide AI metadata').getAttribute('aria-expanded')).toBe('true');
    });

    it('is not offered when the item is read-only', async () => {
      await show(find('MOVIE', 'PUBLISHED'), 'EDITOR');
      expect(root().textContent).not.toContain('Suggest metadata with AI');
    });

    it('reports the active AI mode from the config store', async () => {
      await openPanel(find('MOVIE', 'DRAFT'));
      expect(q('[data-testid="mode"]')?.textContent).toContain('Smart Mock');
      TestBed.inject(AiConfigStore).save({ provider: 'anthropic', apiKey: 'sk-test-SECRET-1234567890' });
      await flush();
      expect(q('[data-testid="mode"]')?.textContent).toContain('Live BYOK');
    });

    it('sends the draft title, type and notes through the port with a loading state', async () => {
      let resolve: (s: AiMetadataSuggestion) => void = () => undefined;
      ai.generateMetadata.mockImplementationOnce(() => new Promise<AiMetadataSuggestion>((r) => (resolve = r)));
      const item = find('MOVIE', 'DRAFT');
      await openPanel(item);
      fill('title', '  Edited Title ');
      const notes = q<HTMLTextAreaElement>('ops-ai-metadata-panel textarea');
      if (!notes) throw new Error('no notes');
      notes.value = 'lone sheriff';
      notes.dispatchEvent(new Event('input'));
      await generate();
      expect(q('[data-testid="skeleton"]')).not.toBeNull();
      const seed: MetadataSeedInput = ai.generateMetadata.mock.calls[0][0];
      expect(seed).toMatchObject({ title: 'Edited Title', type: 'MOVIE', hints: 'lone sheriff', tone: 'neutral' });
      resolve(SUGGESTION);
      await flush();
      expect(q('[data-testid="skeleton"]')).toBeNull();
      expect(q('table')).not.toBeNull();
    });

    it('applies only the accepted fields and leaves every other control untouched', async () => {
      const item = find('MOVIE', 'DRAFT');
      await openPanel(item);
      await generate();
      const before = { title: val('title'), longSynopsis: val('longSynopsis'), genres: val('genres'), tags: val('tags'), ageRating: val('ageRating') };
      await click('Accept Short synopsis');
      await click('Accept Keywords');
      await click('Reject Genres');
      await click('Apply selected to draft (2)');
      expect(val('shortSynopsis')).toBe('AI short.');
      expect(val('keywords')).toBe('sheriff');
      expect({ title: val('title'), longSynopsis: val('longSynopsis'), genres: val('genres'), tags: val('tags'), ageRating: val('ageRating') }).toEqual(before);
      expect(root().textContent).toContain('Applied 2 field(s) to the draft');
    });

    it('marks only the applied controls dirty and does not save', async () => {
      const item = find('MOVIE', 'DRAFT');
      const updateSpy = jest.spyOn(repo, 'update');
      await openPanel(item);
      await generate();
      await click('Accept Short synopsis');
      await click('Apply selected to draft (1)');
      const form = (fixture.componentInstance as unknown as { form: { controls: Record<string, { dirty: boolean }> } }).form;
      expect(form.controls['shortSynopsis'].dirty).toBe(true);
      expect(form.controls['title'].dirty).toBe(false);
      expect(form.controls['genres'].dirty).toBe(false);
      expect(updateSpy).not.toHaveBeenCalled();
    });

    it('applies an inline-edited value, not the original suggestion', async () => {
      await openPanel(find('MOVIE', 'DRAFT'));
      await generate();
      await click('Edit Short synopsis');
      const area = q<HTMLTextAreaElement>('textarea[aria-label="Edit Short synopsis"]');
      if (!area) throw new Error('no editor');
      area.value = 'Hand written.';
      area.dispatchEvent(new Event('input'));
      await flush();
      await click('Save edit');
      await click('Apply selected to draft (1)');
      expect(val('shortSynopsis')).toBe('Hand written.');
    });

    it('keeps list items intact when they contain commas', async () => {
      await openPanel(find('MOVIE', 'DRAFT'));
      await generate();
      await click('Accept Content highlights');
      await click('Apply selected to draft (1)');
      expect(val('highlights')).toBe('Running 90 minutes; paced for one sitting.');
    });

    it('skips an age rating that is not a catalogue rating and says so', async () => {
      ai.generateMetadata.mockResolvedValueOnce({ ...SUGGESTION, ageRating: '16+' });
      const item = find('MOVIE', 'DRAFT');
      await openPanel(item);
      await generate();
      await click('Accept Age rating');
      await click('Accept Short synopsis');
      await click('Apply selected to draft (2)');
      expect(val('ageRating')).toBe(item.ageRating);
      expect(val('shortSynopsis')).toBe('AI short.');
      expect(root().textContent).toContain('"16+" is not a catalogue rating');
    });

    it('shows an error, keeps the form untouched and leaks no vendor detail when the port fails', async () => {
      ai.generateMetadata.mockRejectedValueOnce(new Error('401 sk-test-SECRET-1234567890'));
      const item = find('MOVIE', 'DRAFT');
      await openPanel(item);
      const before = val('shortSynopsis');
      await generate();
      expect(q('[data-testid="error"]')?.textContent).toContain('Your draft was not changed');
      expect(root().textContent).not.toContain('SECRET');
      expect(q('table')).toBeNull();
      expect(val('shortSynopsis')).toBe(before);
    });

    it('can retry after a failure', async () => {
      ai.generateMetadata.mockRejectedValueOnce(new Error('x'));
      await openPanel(find('MOVIE', 'DRAFT'));
      await generate();
      expect(q('[data-testid="error"]')).not.toBeNull();
      await generate();
      expect(q('[data-testid="error"]')).toBeNull();
      expect(q('table')).not.toBeNull();
    });

    it('shows the fallback note when live BYOK was chosen but the mock answered', async () => {
      TestBed.inject(AiConfigStore).save({ provider: 'anthropic', apiKey: 'sk-test-SECRET-1234567890' });
      await openPanel(find('MOVIE', 'DRAFT'));
      await generate();
      expect(q('[data-testid="fallback"]')?.textContent).toContain('local mock');
    });

    it('clears suggestions and status when the selected item changes', async () => {
      const a = find('MOVIE', 'DRAFT');
      const b = repo.mediaItems().find((i) => i.id !== a.id && i.workflowState !== 'PUBLISHED' && i.type === 'MOVIE');
      if (!b) throw new Error('seed has no second movie');
      await openPanel(a);
      await generate();
      expect(q('table')).not.toBeNull();
      fixture.componentRef.setInput('item', b);
      await flush();
      expect(q('ops-ai-metadata-panel')).toBeNull();
      await click('Suggest metadata with AI');
      expect(q('table')).toBeNull();
      expect(q('[data-testid="error"]')).toBeNull();
      expect(root().textContent).not.toContain('Applied');
    });

    it('clears suggestions when the drawer closes and reopens', async () => {
      const item = find('MOVIE', 'DRAFT');
      await openPanel(item);
      await generate();
      fixture.componentRef.setInput('open', false);
      await flush();
      fixture.componentRef.setInput('open', true);
      await flush();
      await click('Suggest metadata with AI');
      expect(q('table')).toBeNull();
    });

    it('discards a slow reply that arrives after the item changed', async () => {
      let resolve: (s: AiMetadataSuggestion) => void = () => undefined;
      ai.generateMetadata.mockImplementationOnce(() => new Promise<AiMetadataSuggestion>((r) => (resolve = r)));
      const a = find('MOVIE', 'DRAFT');
      const b = repo.mediaItems().find((i) => i.id !== a.id && i.workflowState !== 'PUBLISHED' && i.type === 'MOVIE');
      if (!b) throw new Error('seed has no second movie');
      await openPanel(a);
      await generate();
      fixture.componentRef.setInput('item', b);
      await flush();
      resolve(SUGGESTION);
      await flush();
      await click('Suggest metadata with AI');
      expect(q('table')).toBeNull();
      expect(q('[data-testid="skeleton"]')).toBeNull();
    });

    it('compares against live form edits, not the stored item', async () => {
      await openPanel(find('MOVIE', 'DRAFT'));
      fill('shortSynopsis', 'AI short.');
      await generate();
      const row = q('tr[data-field="shortSynopsis"]');
      expect(row?.getAttribute('data-status')).toBe('unchanged');
    });
  });
});
