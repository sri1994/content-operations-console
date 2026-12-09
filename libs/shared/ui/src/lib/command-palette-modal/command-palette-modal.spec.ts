import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import { MediaItem, NAV_COMMANDS, PaletteResult } from '@ops/shared/domain';
import { PaletteQuickAction, UiCommandPaletteModalComponent } from './command-palette-modal';

const item = { id: 'm1', title: 'Nosferatu', type: 'MOVIE', workflowState: 'PUBLISHED', readinessScore: 90 } as MediaItem;

@Component({
  imports: [UiCommandPaletteModalComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `
    <button id="opener" type="button">opener</button>
    <ops-command-palette-modal
      [open]="open()"
      [query]="query()"
      [results]="results()"
      [activeIndex]="active()"
      (queryChange)="query.set($event); typed.set($event)"
      (activeIndexChange)="active.set($event)"
      (selectResult)="selected.set($event)"
      (quickAction)="quick.set($event)"
      (closed)="open.set(false)"
    />
  `,
})
class Host {
  open = signal(false);
  query = signal('');
  typed = signal<string | null>(null);
  active = signal(0);
  results = signal<PaletteResult[]>([{ kind: 'media', item }, NAV_COMMANDS[1]]);
  selected = signal<PaletteResult | null>(null);
  quick = signal<PaletteQuickAction | null>(null);
}

describe('UiCommandPaletteModalComponent', () => {
  const proto = HTMLDialogElement.prototype;
  const original = { showModal: proto.showModal, close: proto.close };
  let fixture: ComponentFixture<Host>;
  let host: Host;
  let el: HTMLElement;

  const input = (): HTMLInputElement => el.querySelector('input') as HTMLInputElement;
  const key = (k: string): void => {
    input().dispatchEvent(new KeyboardEvent('keydown', { key: k, bubbles: true, cancelable: true }));
  };
  const openIt = async (): Promise<void> => {
    (el.querySelector('#opener') as HTMLButtonElement).focus();
    host.open.set(true);
    await fixture.whenStable();
  };

  beforeEach(async () => {
    proto.showModal = function (this: HTMLDialogElement) {
      this.setAttribute('open', '');
    };
    proto.close = function (this: HTMLDialogElement) {
      this.removeAttribute('open');
    };
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    fixture = TestBed.createComponent(Host);
    host = fixture.componentInstance;
    el = fixture.nativeElement as HTMLElement;
    document.body.appendChild(el);
    await fixture.whenStable();
  });

  afterEach(() => {
    el.remove();
    proto.showModal = original.showModal;
    proto.close = original.close;
  });

  it('is closed by default and opens with the input focused', async () => {
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(false);
    await openIt();
    expect(el.querySelector('dialog')?.hasAttribute('open')).toBe(true);
    expect(document.activeElement).toBe(input());
  });

  it('restores focus to the previously focused element on close', async () => {
    await openIt();
    host.open.set(false);
    await fixture.whenStable();
    expect(document.activeElement).toBe(el.querySelector('#opener'));
  });

  it('shows media details and page commands', async () => {
    await openIt();
    const options = el.querySelectorAll('[role=option]');
    expect(options).toHaveLength(2);
    expect(options[0].textContent).toContain('Nosferatu');
    expect(options[0].textContent).toContain('Movie');
    expect(options[0].querySelector('ops-badge')).not.toBeNull();
    expect(options[0].querySelector('ops-score-ring')).not.toBeNull();
    expect(options[1].textContent).toContain('Go to Catalogue');
  });

  it('emits queryChange when typing', async () => {
    await openIt();
    input().value = 'nos';
    input().dispatchEvent(new Event('input'));
    expect(host.typed()).toBe('nos');
  });

  it('moves the active index with ArrowDown/ArrowUp and wraps', async () => {
    await openIt();
    key('ArrowDown');
    await fixture.whenStable();
    expect(host.active()).toBe(1);
    key('ArrowDown');
    await fixture.whenStable();
    expect(host.active()).toBe(0);
    key('ArrowUp');
    await fixture.whenStable();
    expect(host.active()).toBe(1);
  });

  it('selects the active result on Enter and on click', async () => {
    await openIt();
    host.active.set(1);
    await fixture.whenStable();
    key('Enter');
    expect(host.selected()).toEqual(NAV_COMMANDS[1]);
    el.querySelectorAll<HTMLElement>('[role=option]')[0].click();
    expect(host.selected()).toEqual({ kind: 'media', item });
  });

  it('marks the active option for assistive tech', async () => {
    await openIt();
    const options = el.querySelectorAll('[role=option]');
    expect(options[0].getAttribute('aria-selected')).toBe('true');
    expect(input().getAttribute('aria-activedescendant')).toBe(options[0].id);
  });

  it('closes on Escape and on backdrop click', async () => {
    await openIt();
    key('Escape');
    expect(host.open()).toBe(false);
    host.open.set(true);
    await fixture.whenStable();
    el.querySelector('dialog')?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(host.open()).toBe(false);
  });

  it('quick buttons emit their target without selecting the row', async () => {
    await openIt();
    const [quality, enhance] = Array.from(el.querySelectorAll<HTMLButtonElement>('.quick button'));
    quality.click();
    expect(host.quick()).toEqual({ result: { kind: 'media', item }, target: 'quality' });
    enhance.click();
    expect(host.quick()?.target).toBe('enhance');
    expect(host.selected()).toBeNull();
  });

  it('shows an empty state and ignores Enter/arrows when there are no results', async () => {
    host.results.set([]);
    host.query.set('zzz');
    await openIt();
    expect(el.querySelector('.empty')?.textContent).toContain('No matches for “zzz”');
    key('Enter');
    key('ArrowDown');
    expect(host.selected()).toBeNull();
    expect(input().hasAttribute('aria-activedescendant')).toBe(false);
  });
});
