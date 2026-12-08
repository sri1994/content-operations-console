import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AiProviderConfig, AiProviderMode } from '@ops/shared/domain';
import { UiAiSettingsModalComponent } from './ai-settings-modal';

describe('UiAiSettingsModalComponent', () => {
  // JSDOM does not implement showModal/close on <dialog>.
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };

  let fixture: ComponentFixture<UiAiSettingsModalComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = <T extends HTMLElement>(sel: string): T => {
    const el = root().querySelector<T>(sel);
    if (!el) throw new Error(`missing ${sel}`);
    return el;
  };
  const buttonByText = (t: string): HTMLButtonElement => {
    const b = Array.from(root().querySelectorAll('button')).find((x) => x.textContent?.trim() === t);
    if (!b) throw new Error(`no button ${t}`);
    return b;
  };

  let saved: AiProviderConfig[];
  let cleared: number;
  let closed: number;
  let modes: AiProviderMode[];

  async function show(inputs: Record<string, unknown> = {}): Promise<void> {
    fixture.componentRef.setInput('open', true);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    await fixture.whenStable();
  }

  async function type(sel: string, value: string): Promise<void> {
    const el = q<HTMLInputElement>(sel);
    el.value = value;
    el.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  beforeEach(() => {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    fixture = TestBed.createComponent(UiAiSettingsModalComponent);
    saved = [];
    modes = [];
    cleared = 0;
    closed = 0;
    const c = fixture.componentInstance;
    c.saved.subscribe((e) => saved.push(e));
    c.keyCleared.subscribe(() => cleared++);
    c.closed.subscribe(() => closed++);
    c.modeChange.subscribe((m) => modes.push(m));
  });

  afterEach(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  it('is closed until opened, then closes again', async () => {
    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();
    expect(q('dialog').hasAttribute('open')).toBe(false);
    await show();
    expect(q('dialog').hasAttribute('open')).toBe(true);
    fixture.componentRef.setInput('open', false);
    await fixture.whenStable();
    expect(q('dialog').hasAttribute('open')).toBe(false);
  });

  it('masks the key by default and reveals it on demand', async () => {
    await show();
    expect(q<HTMLInputElement>('input[autocomplete="off"][id$="-key"]').type).toBe('password');
    buttonByText('Show').click();
    await fixture.whenStable();
    expect(q<HTMLInputElement>('input[id$="-key"]').type).toBe('text');
    expect(buttonByText('Hide').getAttribute('aria-pressed')).toBe('true');
  });

  it('documents session-only storage and browser exposure', async () => {
    await show();
    const note = q('.warning').textContent ?? '';
    expect(note).toContain('sessionStorage');
    expect(note).toContain('any script');
    expect(note).toContain('direct-browser-access');
  });

  it('disables Save and Clear key with no key typed or stored', async () => {
    await show({ hasKey: false });
    expect(buttonByText('Save').disabled).toBe(true);
    expect(buttonByText('Clear key').disabled).toBe(true);
  });

  it('emits the typed key with provider and model, then wipes the field', async () => {
    await show({ provider: 'openai' });
    await type('input[id$="-key"]', '  sk-typed-1234  ');
    await type('input[type="text"]:not([id$="-key"])', ' my-model ');
    q<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true }));
    await fixture.whenStable();
    expect(saved).toEqual([{ provider: 'openai', apiKey: 'sk-typed-1234', model: 'my-model' }]);
    expect(q<HTMLInputElement>('input[id$="-key"]').value).toBe('');
  });

  it('omits an empty model', async () => {
    await show();
    await type('input[id$="-key"]', 'k-abcdefghijkl');
    q<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(saved[0]).toEqual({ provider: 'anthropic', apiKey: 'k-abcdefghijkl' });
  });

  it('lets a stored key be kept while provider changes (blank key emitted)', async () => {
    await show({ hasKey: true, maskedKey: '••••1234' });
    const select = q<HTMLSelectElement>('select');
    select.value = 'gemini';
    select.dispatchEvent(new Event('change'));
    await fixture.whenStable();
    expect(buttonByText('Save').disabled).toBe(false);
    q<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(saved).toEqual([{ provider: 'gemini', apiKey: '' }]);
  });

  it('never renders the key, only the masked hint', async () => {
    await show({ hasKey: true, maskedKey: '••••1234' });
    expect(root().textContent).toContain('••••1234');
    expect(q<HTMLInputElement>('input[id$="-key"]').value).toBe('');
  });

  it('does not emit when saving is not allowed', async () => {
    await show({ hasKey: false });
    q<HTMLFormElement>('form').dispatchEvent(new Event('submit', { cancelable: true }));
    expect(saved).toEqual([]);
  });

  it('clears the key with one click', async () => {
    await show({ hasKey: true, maskedKey: '••••1234' });
    await type('input[id$="-key"]', 'half-typed');
    buttonByText('Clear key').click();
    await fixture.whenStable();
    expect(cleared).toBe(1);
    expect(q<HTMLInputElement>('input[id$="-key"]').value).toBe('');
  });

  it('only enables the live mode when a key is held, and reports mode changes', async () => {
    await show({ hasKey: false });
    const live = q<HTMLInputElement>('input[type="radio"][value="byok"]');
    expect(live.disabled).toBe(true);
    await show({ hasKey: true, mode: 'byok' });
    expect(live.disabled).toBe(false);
    expect(live.checked).toBe(true);
    q<HTMLInputElement>('input[type="radio"][value="mock"]').dispatchEvent(new Event('change'));
    expect(modes).toEqual(['mock']);
  });

  it('shows the vendor default model as the placeholder', async () => {
    await show({ defaultModels: { anthropic: 'a-default', openai: 'o-default', gemini: 'g-default' }, provider: 'openai' });
    expect(q<HTMLInputElement>('input[type="text"]:not([id$="-key"])').placeholder).toBe('o-default');
  });

  it('closes via Close, Esc and a backdrop click, discarding the typed key', async () => {
    await show();
    await type('input[id$="-key"]', 'will-be-dropped');
    buttonByText('Close').click();
    q('dialog').dispatchEvent(new Event('cancel', { cancelable: true }));
    q('dialog').click();
    expect(closed).toBe(3);
    await fixture.whenStable();
    expect(q<HTMLInputElement>('input[id$="-key"]').value).toBe('');
  });

  it('resets drafts from the inputs each time it opens', async () => {
    await show({ provider: 'gemini', model: 'saved-model' });
    expect(q<HTMLSelectElement>('select').value).toBe('gemini');
    expect(q<HTMLInputElement>('input[type="text"]:not([id$="-key"])').value).toBe('saved-model');
  });
});
