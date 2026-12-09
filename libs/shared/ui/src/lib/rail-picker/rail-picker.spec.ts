import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { RailOption, UiRailPickerComponent } from './rail-picker';

@Component({
  imports: [UiRailPickerComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ops-rail-picker
    [open]="open()"
    itemTitle="Nosferatu"
    [rails]="rails()"
    (picked)="picked.set($event)"
    (closed)="closed.set(true)"
  />`,
})
class Host {
  open = signal(true);
  rails = signal<RailOption[]>([
    { id: 'r1', title: 'Classic Horror', count: 4 },
    { id: 'r2', title: 'New', count: 1 },
  ]);
  picked = signal<string | null>(null);
  closed = signal(false);
}

describe('UiRailPickerComponent', () => {
  async function setup() {
    await TestBed.configureTestingModule({ imports: [Host] }).compileComponents();
    const fixture = TestBed.createComponent(Host);
    await fixture.whenStable();
    return { fixture, el: fixture.nativeElement as HTMLElement };
  }

  it('lists rails with pluralised counts and emits the picked id', async () => {
    const { fixture, el } = await setup();
    const buttons = Array.from(el.querySelectorAll<HTMLButtonElement>('li button'));
    expect(buttons.map((b) => b.querySelector('span')?.textContent)).toEqual(['Classic Horror', 'New']);
    expect(buttons.map((b) => b.querySelector('.count')?.textContent)).toEqual(['4 titles', '1 title']);
    buttons[1].click();
    expect(fixture.componentInstance.picked()).toBe('r2');
  });

  it('shows an empty message when there are no rails', async () => {
    const { fixture, el } = await setup();
    fixture.componentInstance.rails.set([]);
    await fixture.whenStable();
    expect(el.querySelector('.empty')).not.toBeNull();
    expect(el.querySelector('li')).toBeNull();
  });

  it('renders nothing while closed and emits closed from the close button', async () => {
    const { fixture, el } = await setup();
    el.querySelector<HTMLButtonElement>('.close')?.click();
    expect(fixture.componentInstance.closed()).toBe(true);
    fixture.componentInstance.open.set(false);
    await fixture.whenStable();
    expect(el.querySelector('li')).toBeNull();
  });
});
