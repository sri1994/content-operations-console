import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UserRole } from '@ops/shared/domain';
import { Theme } from '@ops/shared/ui';
import { ShellHeader } from './shell-header';

describe('ShellHeader', () => {
  let fixture: ComponentFixture<ShellHeader>;
  let el: HTMLElement;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [ShellHeader],
    }).compileComponents();
    fixture = TestBed.createComponent(ShellHeader);
    fixture.componentRef.setInput('role', 'EDITOR' satisfies UserRole);
    fixture.componentRef.setInput('theme', 'dark' satisfies Theme);
    await fixture.whenStable();
    el = fixture.nativeElement as HTMLElement;
  });

  it('lists every role and selects the active one', () => {
    const select = el.querySelector('select') as HTMLSelectElement;
    expect(Array.from(select.options).map((o) => o.value)).toEqual([
      'EDITOR',
      'SENIOR_EDITOR',
      'ADMIN',
    ]);
    expect(select.value).toBe('EDITOR');
  });

  it('emits the chosen role', () => {
    const spy = jest.fn();
    fixture.componentInstance.roleChange.subscribe(spy);
    const select = el.querySelector('select') as HTMLSelectElement;
    select.value = 'ADMIN';
    select.dispatchEvent(new Event('change'));
    expect(spy).toHaveBeenCalledWith('ADMIN');
  });

  it('does not emit for an unknown select value', () => {
    const spy = jest.fn();
    fixture.componentInstance.roleChange.subscribe(spy);
    const select = el.querySelector('select') as HTMLSelectElement;
    select.dispatchEvent(new Event('change'));
    select.add(new Option('x', 'GUEST'));
    select.value = 'GUEST';
    select.dispatchEvent(new Event('change'));
    expect(spy).not.toHaveBeenCalledWith('GUEST');
  });

  it('emits searchRequested on click and on Ctrl+K', () => {
    const spy = jest.fn();
    fixture.componentInstance.searchRequested.subscribe(spy);
    (el.querySelector('.search') as HTMLButtonElement).click();
    document.dispatchEvent(
      new KeyboardEvent('keydown', { key: 'k', ctrlKey: true }),
    );
    expect(spy).toHaveBeenCalledTimes(2);
  });

  it('ignores plain "k" without a modifier', () => {
    const spy = jest.fn();
    fixture.componentInstance.searchRequested.subscribe(spy);
    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'k' }));
    expect(spy).not.toHaveBeenCalled();
  });

  it('emits navToggle and themeToggle', () => {
    const nav = jest.fn();
    const theme = jest.fn();
    fixture.componentInstance.navToggle.subscribe(nav);
    fixture.componentInstance.themeToggle.subscribe(theme);
    const buttons = el.querySelectorAll<HTMLButtonElement>('button.icon');
    buttons[0].click();
    buttons[1].click();
    expect(nav).toHaveBeenCalledTimes(1);
    expect(theme).toHaveBeenCalledTimes(1);
  });

  it('shows the local mock AI badge by default and the live one when told', async () => {
    const badge = (): string => el.querySelector('ops-ai-mode-badge')?.textContent?.trim() ?? '';
    expect(badge()).toBe('AI: Local Smart Mock');
    fixture.componentRef.setInput('aiMode', 'byok');
    await fixture.whenStable();
    expect(badge()).toBe('AI: Live BYOK');
  });

  it('emits aiSettingsRequested when the badge is clicked', () => {
    const spy = jest.fn();
    fixture.componentInstance.aiSettingsRequested.subscribe(spy);
    (el.querySelector('ops-ai-mode-badge button') as HTMLButtonElement).click();
    expect(spy).toHaveBeenCalledTimes(1);
  });
});
