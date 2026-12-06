import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { NAV_ITEMS, ShellNav } from './shell-nav';

describe('ShellNav', () => {
  async function setup(collapsed?: boolean) {
    await TestBed.configureTestingModule({
      imports: [ShellNav],
      providers: [provideRouter([])],
    }).compileComponents();
    const fixture = TestBed.createComponent(ShellNav);
    if (collapsed !== undefined) {
      fixture.componentRef.setInput('collapsed', collapsed);
    }
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('renders a link for every nav item', async () => {
    const el = await setup();
    const links = Array.from(el.querySelectorAll('a'));
    expect(links.map((a) => a.getAttribute('href'))).toEqual(
      NAV_ITEMS.map((i) => i.path),
    );
  });

  it('is expanded by default and has no tooltip titles', async () => {
    const el = await setup();
    expect(el.querySelector('nav')?.classList.contains('collapsed')).toBe(
      false,
    );
    expect(el.querySelector('a')?.hasAttribute('title')).toBe(false);
  });

  it('marks the nav collapsed and adds tooltips when collapsed', async () => {
    const el = await setup(true);
    expect(el.querySelector('nav')?.classList.contains('collapsed')).toBe(true);
    expect(el.querySelector('a')?.getAttribute('title')).toBe(
      NAV_ITEMS[0].label,
    );
  });

  it('keeps an accessible name for each link when collapsed', async () => {
    const el = await setup(true);
    const names = Array.from(el.querySelectorAll('a')).map((a) =>
      a.getAttribute('aria-label'),
    );
    expect(names).toEqual(NAV_ITEMS.map((i) => i.label));
  });
});
