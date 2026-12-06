import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiConfirmDialogComponent } from './confirm-dialog';

@Component({
  imports: [UiConfirmDialogComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <ops-confirm-dialog
      [open]="open()"
      [title]="title()"
      [message]="message()"
      [variant]="variant()"
      [busy]="busy()"
      confirmLabel="Delete"
      (confirmed)="confirmed.update((n) => n + 1)"
      (cancelled)="cancelled.update((n) => n + 1)"
    />
  `,
})
class HostComponent {
  open = signal(false);
  title = signal('Delete title?');
  message = signal('This cannot be undone.');
  variant = signal<'default' | 'destructive'>('default');
  busy = signal(false);
  confirmed = signal(0);
  cancelled = signal(0);
}

describe('UiConfirmDialogComponent', () => {
  // JSDOM does not implement showModal/close: install minimal stand-ins and restore them afterwards.
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };
  let showModal: jest.Mock;
  let close: jest.Mock;

  beforeAll(() => {
    showModal = jest.fn(function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    });
    close = jest.fn(function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    });
    proto.showModal = showModal;
    proto.close = close;
  });

  afterAll(() => {
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;

  const dialog = () => el.querySelector('dialog') as HTMLDialogElement;
  const btn = (cls: string) => el.querySelector<HTMLButtonElement>(`button.${cls}`) as HTMLButtonElement;

  async function update(fn?: () => void): Promise<void> {
    fn?.();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    showModal.mockClear();
    close.mockClear();
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    document.body.appendChild(el);
    await update();
  });

  afterEach(() => el.remove());

  it('stays closed until open is true', () => {
    expect(showModal).not.toHaveBeenCalled();
    expect(dialog().open).toBe(false);
  });

  it('opens with showModal and closes with close', async () => {
    await update(() => host.open.set(true));
    expect(showModal).toHaveBeenCalledTimes(1);
    expect(dialog().open).toBe(true);
    await update(() => host.open.set(false));
    expect(close).toHaveBeenCalledTimes(1);
    expect(dialog().open).toBe(false);
  });

  it('does not call showModal again when re-rendered while open', async () => {
    await update(() => host.open.set(true));
    await update(() => host.title.set('Another title'));
    expect(showModal).toHaveBeenCalledTimes(1);
  });

  it('renders title, message and labels with aria wiring', async () => {
    await update(() => host.open.set(true));
    expect(dialog().getAttribute('role')).toBe('alertdialog');
    expect(el.querySelector('h2')?.textContent).toBe('Delete title?');
    expect(el.querySelector('p')?.textContent).toBe('This cannot be undone.');
    expect(btn('confirm').textContent?.trim()).toBe('Delete');
    expect(btn('cancel').textContent?.trim()).toBe('Cancel');
    expect(dialog().getAttribute('aria-labelledby')).toBe(el.querySelector('h2')?.id);
    expect(dialog().getAttribute('aria-describedby')).toBe(el.querySelector('p')?.id);
  });

  it('omits the message and aria-describedby when message is empty', async () => {
    await update(() => {
      host.message.set('');
      host.open.set(true);
    });
    expect(el.querySelector('p')).toBeNull();
    expect(dialog().getAttribute('aria-describedby')).toBeNull();
  });

  it('emits confirmed and cancelled from the buttons', async () => {
    await update(() => host.open.set(true));
    btn('confirm').click();
    btn('cancel').click();
    expect(host.confirmed()).toBe(1);
    expect(host.cancelled()).toBe(1);
  });

  it('focuses Confirm for default and Cancel for destructive', async () => {
    await update(() => host.open.set(true));
    expect(document.activeElement).toBe(btn('confirm'));
    await update(() => host.open.set(false));
    await update(() => {
      host.variant.set('destructive');
      host.open.set(true);
    });
    expect(document.activeElement).toBe(btn('cancel'));
    expect(dialog().classList).toContain('destructive');
  });

  describe('dismissal', () => {
    beforeEach(async () => update(() => host.open.set(true)));

    it('Esc (native cancel) emits cancelled and prevents the native close', () => {
      const event = new Event('cancel', { cancelable: true });
      dialog().dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(host.cancelled()).toBe(1);
      expect(dialog().open).toBe(true);
    });

    it('a backdrop click (target is the dialog) emits cancelled', () => {
      dialog().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(host.cancelled()).toBe(1);
    });

    it('clicks inside the content do not cancel', () => {
      el.querySelector<HTMLElement>('.content')?.click();
      el.querySelector<HTMLElement>('h2')?.click();
      expect(host.cancelled()).toBe(0);
    });
  });

  describe('while busy', () => {
    beforeEach(async () => {
      await update(() => host.open.set(true));
      await update(() => host.busy.set(true));
    });

    it('disables both buttons and flags aria-busy', () => {
      expect(btn('confirm').disabled).toBe(true);
      expect(btn('cancel').disabled).toBe(true);
      expect(dialog().getAttribute('aria-busy')).toBe('true');
    });

    it('blocks Esc but still prevents the native close', () => {
      const event = new Event('cancel', { cancelable: true });
      dialog().dispatchEvent(event);
      expect(event.defaultPrevented).toBe(true);
      expect(host.cancelled()).toBe(0);
      expect(dialog().open).toBe(true);
    });

    it('blocks backdrop clicks', () => {
      dialog().dispatchEvent(new MouseEvent('click', { bubbles: true }));
      expect(host.cancelled()).toBe(0);
    });

    it('blocks confirm, even on programmatic clicks', () => {
      btn('confirm').click();
      expect(host.confirmed()).toBe(0);
    });

    it('resumes normal dismissal once busy clears', async () => {
      await update(() => host.busy.set(false));
      dialog().dispatchEvent(new Event('cancel', { cancelable: true }));
      expect(host.cancelled()).toBe(1);
    });
  });
});
