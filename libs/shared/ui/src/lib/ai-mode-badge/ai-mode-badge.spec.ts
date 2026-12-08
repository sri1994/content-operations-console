import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AiProviderMode } from '@ops/shared/domain';
import { UiAiModeBadgeComponent } from './ai-mode-badge';

describe('UiAiModeBadgeComponent', () => {
  let fixture: ComponentFixture<UiAiModeBadgeComponent>;
  const btn = (): HTMLButtonElement => (fixture.nativeElement as HTMLElement).querySelector('button') as HTMLButtonElement;

  async function render(mode: AiProviderMode): Promise<void> {
    fixture.componentRef.setInput('mode', mode);
    await fixture.whenStable();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiAiModeBadgeComponent);
  });

  it('shows the local mock label', async () => {
    await render('mock');
    expect(btn().textContent?.trim()).toBe('AI: Local Smart Mock');
    expect(btn().classList.contains('mode-mock')).toBe(true);
  });

  it('shows the live BYOK label and updates when the mode changes', async () => {
    await render('mock');
    await render('byok');
    expect(btn().textContent?.trim()).toBe('AI: Live BYOK');
    expect(btn().classList.contains('mode-byok')).toBe(true);
  });

  it('is an accessible dialog trigger that emits when activated', async () => {
    await render('mock');
    let count = 0;
    fixture.componentInstance.activated.subscribe(() => count++);
    expect(btn().getAttribute('aria-haspopup')).toBe('dialog');
    expect(btn().getAttribute('aria-label')).toBe('AI provider settings');
    btn().click();
    expect(count).toBe(1);
  });
});
