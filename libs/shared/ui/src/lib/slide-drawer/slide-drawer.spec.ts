import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiSlideDrawerComponent } from './slide-drawer';

@Component({
  imports: [UiSlideDrawerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="trigger" type="button">Open</button>
    <ops-slide-drawer
      [open]="open()"
      [title]="title()"
      [side]="side()"
      [width]="width()"
      (closed)="closedCount.update((n) => n + 1)"
    >
      <p class="content">Details</p>
      <button opsDrawerFooter type="button" class="footer-btn">Save</button>
    </ops-slide-drawer>
  `,
})
class HostComponent {
  open = signal(false);
  title = signal('Edit item');
  side = signal<'right' | 'left'>('right');
  width = signal('28rem');
  closedCount = signal(0);
}

describe('UiSlideDrawerComponent', () => {
  let fixture: ComponentFixture<HostComponent>;
  let host: HostComponent;
  let el: HTMLElement;

  const panel = () => el.querySelector<HTMLElement>('.panel');

  async function update(fn?: () => void): Promise<void> {
    fn?.();
    fixture.detectChanges();
    await fixture.whenStable();
    fixture.detectChanges();
  }

  beforeEach(async () => {
    fixture = TestBed.createComponent(HostComponent);
    host = fixture.componentInstance;
    el = fixture.nativeElement;
    document.body.appendChild(el);
    await update();
  });

  afterEach(() => el.remove());

  it('renders nothing while closed', () => {
    expect(panel()).toBeNull();
  });

  it('renders an accessible non-modal dialog with title and projected content', async () => {
    await update(() => host.open.set(true));
    const p = panel() as HTMLElement;
    expect(p.getAttribute('role')).toBe('dialog');
    expect(p.getAttribute('aria-modal')).toBe('false');
    const heading = p.querySelector('h2') as HTMLElement;
    expect(p.getAttribute('aria-labelledby')).toBe(heading.id);
    expect(heading.textContent).toBe('Edit item');
    expect(p.querySelector('.content')?.textContent).toBe('Details');
    expect(p.querySelector('footer .footer-btn')).not.toBeNull();
  });

  it('applies width and side', async () => {
    await update(() => {
      host.open.set(true);
      host.width.set('40rem');
      host.side.set('left');
    });
    expect(panel()?.style.width).toBe('40rem');
    expect(panel()?.classList).toContain('left');
  });

  it('moves focus into the panel on open and restores it on close', async () => {
    const trigger = el.querySelector<HTMLElement>('#trigger') as HTMLElement;
    trigger.focus();
    await update(() => host.open.set(true));
    expect(document.activeElement).toBe(panel());
    await update(() => host.open.set(false));
    expect(document.activeElement).toBe(trigger);
  });

  it('emits closed on the close button', async () => {
    await update(() => host.open.set(true));
    el.querySelector<HTMLButtonElement>('.close')?.click();
    expect(host.closedCount()).toBe(1);
  });

  it('emits closed on Escape', async () => {
    await update(() => host.open.set(true));
    panel()?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(host.closedCount()).toBe(1);
  });

  it('does not close itself — the parent owns the open state', async () => {
    await update(() => host.open.set(true));
    el.querySelector<HTMLButtonElement>('.close')?.click();
    await update();
    expect(panel()).not.toBeNull();
  });

  it('uses a unique title id per instance', async () => {
    const other = TestBed.createComponent(HostComponent);
    other.componentInstance.open.set(true);
    other.detectChanges();
    await update(() => host.open.set(true));
    const ids = [fixture, other].map((f) => f.nativeElement.querySelector('h2').id);
    expect(ids[0]).not.toBe(ids[1]);
  });
});
