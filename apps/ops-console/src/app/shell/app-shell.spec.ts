import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { AI_SESSION_KEY, AiConfigStore, CurrentUserStore, ToastStore } from '@ops/shared/data-access';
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
});
