import { ComponentFixture, TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { CurrentUserStore } from '@ops/shared/data-access';
import { AppShell } from './app-shell';

describe('AppShell', () => {
  let fixture: ComponentFixture<AppShell>;
  let el: HTMLElement;

  beforeEach(async () => {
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
});
