import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Router, provideRouter } from '@angular/router';
import { AI_SESSION_KEY, AiConfigStore, CatalogueRepositoryService, CurrentUserStore, ToastStore } from '@ops/shared/data-access';
import { AppShell } from './app-shell';

describe('AppShell', () => {
  // JSDOM does not implement showModal/close on <dialog>.
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };

  let fixture: ComponentFixture<AppShell>;
  let el: HTMLElement;

  beforeEach(async () => {
    sessionStorage.clear();
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    await TestBed.configureTestingModule({
      imports: [AppShell],
      providers: [provideRouter([])],
    }).compileComponents();
    fixture = TestBed.createComponent(AppShell);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  const shell = () => el.querySelector('.shell') as HTMLElement;
  const click = async (selector: string, index = 0) => {
    el.querySelectorAll<HTMLElement>(selector)[index].click();
    await fixture.whenStable();
  };

  it('renders header, nav and a router outlet', () => {
    expect(el.querySelector('ops-shell-header')).not.toBeNull();
    expect(el.querySelector('ops-shell-nav')).not.toBeNull();
    expect(el.querySelector('router-outlet')).not.toBeNull();
  });

  it('starts expanded and toggles the nav collapsed state', async () => {
    expect(shell().classList.contains('nav-collapsed')).toBe(false);
    await click('button.icon', 0);
    expect(shell().classList.contains('nav-collapsed')).toBe(true);
    await click('button.icon', 0);
    expect(shell().classList.contains('nav-collapsed')).toBe(false);
  });

  it('toggles the theme and reflects it on the document root', async () => {
    expect(document.documentElement.dataset['theme']).toBe('dark');
    await click('button.icon', 1);
    expect(document.documentElement.dataset['theme']).toBe('light');
  });

  it('writes the selected role to the user store', async () => {
    const store = TestBed.inject(CurrentUserStore);
    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'SENIOR_EDITOR';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(store.role()).toBe('SENIOR_EDITOR');
    expect(select.value).toBe('SENIOR_EDITOR');
  });

  afterEach(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  describe('AI settings', () => {
    const dialog = (): HTMLDialogElement => el.querySelector('ops-ai-settings-modal dialog') as HTMLDialogElement;
    const badge = (): string => el.querySelector('ops-ai-mode-badge')?.textContent?.trim() ?? '';
    const keyInput = (): HTMLInputElement => el.querySelector('ops-ai-settings-modal input[id$="-key"]') as HTMLInputElement;

    async function openAndSave(key: string): Promise<void> {
      await click('ops-ai-mode-badge button');
      keyInput().value = key;
      keyInput().dispatchEvent(new Event('input'));
      await fixture.whenStable();
      el.querySelector('ops-ai-settings-modal form')?.dispatchEvent(new Event('submit', { cancelable: true }));
      await fixture.whenStable();
    }

    it('starts in local mock mode with the settings closed', () => {
      expect(badge()).toBe('AI: Local Smart Mock');
      expect(dialog().hasAttribute('open')).toBe(false);
    });

    it('opens the settings from the header badge', async () => {
      await click('ops-ai-mode-badge button');
      expect(dialog().hasAttribute('open')).toBe(true);
    });

    it('saves a key to sessionStorage only, switches the badge and closes', async () => {
      await openAndSave('sk-shell-test-1234567890');
      expect(badge()).toBe('AI: Live BYOK');
      expect(dialog().hasAttribute('open')).toBe(false);
      expect(sessionStorage.getItem(AI_SESSION_KEY)).toContain('sk-shell-test-1234567890');
      expect(localStorage.length).toBe(0);
      expect(TestBed.inject(ToastStore).toasts()[0].message).toContain('Live BYOK is active');
      expect(el.textContent).not.toContain('sk-shell-test-1234567890');
    });

    it('clears the key, returns to mock and removes the session entry', async () => {
      await openAndSave('sk-shell-test-1234567890');
      await click('ops-ai-mode-badge button');
      const clear = Array.from(el.querySelectorAll<HTMLButtonElement>('ops-ai-settings-modal button')).find((b) => b.textContent?.trim() === 'Clear key');
      clear?.click();
      await fixture.whenStable();
      expect(badge()).toBe('AI: Local Smart Mock');
      expect(TestBed.inject(AiConfigStore).hasKey()).toBe(false);
      expect(sessionStorage.getItem(AI_SESSION_KEY)).toBeNull();
    });

    it('renders store toasts in the host and dismisses them', async () => {
      TestBed.inject(ToastStore).show('Heads up', 'warning', 0);
      await fixture.whenStable();
      expect(el.querySelector('ops-toast-host')?.textContent).toContain('Heads up');
      (el.querySelector('ops-toast-host button.close') as HTMLButtonElement).click();
      await fixture.whenStable();
      expect(el.querySelector('ops-toast-host .toast')).toBeNull();
    });
  });

  describe('global quick search', () => {
    const palette = (): HTMLDialogElement => el.querySelector('ops-command-palette-modal dialog') as HTMLDialogElement;
    const field = (): HTMLInputElement => el.querySelector('ops-command-palette-modal input') as HTMLInputElement;
    const options = (): HTMLElement[] => Array.from(el.querySelectorAll<HTMLElement>('ops-command-palette-modal [role=option]'));
    const ctrlK = async (init: KeyboardEventInit = { ctrlKey: true }): Promise<void> => {
      document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k', cancelable: true, ...init }));
      await fixture.whenStable();
    };
    const type = async (text: string): Promise<void> => {
      field().value = text;
      field().dispatchEvent(new Event('input'));
      await fixture.whenStable();
    };
    const press = async (key: string): Promise<void> => {
      field().dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true }));
      await fixture.whenStable();
    };
    let navigate: jest.SpyInstance;
    let navigateByUrl: jest.SpyInstance;

    beforeEach(() => {
      document.body.appendChild(el);
      const router = TestBed.inject(Router);
      navigate = jest.spyOn(router, 'navigate').mockResolvedValue(true);
      navigateByUrl = jest.spyOn(router, 'navigateByUrl').mockResolvedValue(true);
    });

    afterEach(() => el.remove());

    it('opens from the header trigger and focuses the input', async () => {
      expect(palette().hasAttribute('open')).toBe(false);
      await click('button.search');
      expect(palette().hasAttribute('open')).toBe(true);
      expect(document.activeElement).toBe(field());
    });

    it('toggles with Ctrl+K and Cmd+K', async () => {
      await ctrlK();
      expect(palette().hasAttribute('open')).toBe(true);
      await ctrlK({ metaKey: true });
      expect(palette().hasAttribute('open')).toBe(false);
      await ctrlK({ metaKey: true });
      expect(palette().hasAttribute('open')).toBe(true);
    });

    it('starts with page commands and resets the query each time it opens', async () => {
      await ctrlK();
      expect(options().map((o) => o.textContent?.trim())).toEqual(
        expect.arrayContaining([expect.stringContaining('Go to Dashboard'), expect.stringContaining('Go to Home Builder')]),
      );
      await type('zzzz');
      await press('Escape');
      await ctrlK();
      expect(field().value).toBe('');
    });

    it('filters titles by title, tag or genre and shows page commands', async () => {
      const repo = TestBed.inject(CatalogueRepositoryService);
      const first = repo.mediaItems()[0];
      await ctrlK();
      await type(first.title.toUpperCase());
      expect(options()[0].textContent).toContain(first.title);
      const tag = repo.mediaItems().flatMap((m) => m.tags)[0];
      await type(tag);
      expect(options().length).toBeGreaterThan(0);
      await type('catalogue');
      expect(options().map((o) => o.textContent)).toEqual([expect.stringContaining('Go to Catalogue')]);
    });

    it('shows an empty state when nothing matches', async () => {
      await ctrlK();
      await type('qqqq-no-match');
      expect(options()).toHaveLength(0);
      expect(el.querySelector('ops-command-palette-modal .empty')?.textContent).toContain('No matches');
    });

    it('navigates results with ArrowDown and opens the active page command on Enter', async () => {
      await ctrlK();
      await type('go to');
      await press('ArrowDown');
      expect(options()[1].getAttribute('aria-selected')).toBe('true');
      await press('Enter');
      expect(navigateByUrl).toHaveBeenCalledWith('/catalogue');
      expect(palette().hasAttribute('open')).toBe(false);
    });

    it('closes on Escape without navigating', async () => {
      await ctrlK();
      await press('Escape');
      expect(palette().hasAttribute('open')).toBe(false);
      expect(navigate).not.toHaveBeenCalled();
      expect(navigateByUrl).not.toHaveBeenCalled();
    });

    it('selecting a title opens it in the catalogue via ?item=<id>', async () => {
      const first = TestBed.inject(CatalogueRepositoryService).mediaItems()[0];
      await ctrlK();
      await type(first.title);
      options()[0].click();
      await fixture.whenStable();
      expect(navigate).toHaveBeenCalledWith(['/catalogue'], { queryParams: { item: first.id } });
      expect(palette().hasAttribute('open')).toBe(false);
    });

    it('quick buttons deep-link to AI Quality and AI Enhance', async () => {
      const first = TestBed.inject(CatalogueRepositoryService).mediaItems()[0];
      await ctrlK();
      await type(first.title);
      el.querySelectorAll<HTMLButtonElement>('ops-command-palette-modal .quick button')[0].click();
      expect(navigate).toHaveBeenLastCalledWith(['/ai-studio'], { queryParams: { item: first.id, drawer: 'quality' } });
      await ctrlK();
      await type(first.title);
      el.querySelectorAll<HTMLButtonElement>('ops-command-palette-modal .quick button')[1].click();
      expect(navigate).toHaveBeenLastCalledWith(['/ai-studio'], { queryParams: { item: first.id, drawer: 'enhance' } });
    });
  });
});
