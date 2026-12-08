import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CatalogueRepositoryService, CurrentUserStore, PermissionDeniedError } from '@ops/shared/data-access';
import { MediaItem, UserRole, WorkflowState } from '@ops/shared/domain';
import { MediaEditorDrawer } from './media-editor-drawer';

describe('MediaEditorDrawer', () => {
  // JSDOM does not implement showModal/close on <dialog>.
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };

  let fixture: ComponentFixture<MediaEditorDrawer>;
  let repo: CatalogueRepositoryService;
  let user: CurrentUserStore;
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
      repo.update(item.id, { readinessScore: 20 });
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
});
