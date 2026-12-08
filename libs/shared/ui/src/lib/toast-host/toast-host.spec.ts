import { ComponentFixture, TestBed } from '@angular/core/testing';
import { ToastMessage } from '@ops/shared/domain';
import { UiToastHostComponent } from './toast-host';

describe('UiToastHostComponent', () => {
  let fixture: ComponentFixture<UiToastHostComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;

  async function render(toasts: readonly ToastMessage[]): Promise<void> {
    fixture.componentRef.setInput('toasts', toasts);
    await fixture.whenStable();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiToastHostComponent);
  });

  it('always renders a polite live region, even when empty', async () => {
    await render([]);
    const host = root().querySelector('.host');
    expect(host?.getAttribute('aria-live')).toBe('polite');
    expect(root().querySelectorAll('.toast')).toHaveLength(0);
  });

  it('renders each toast with its kind', async () => {
    await render([
      { id: 1, kind: 'warning', message: 'Careful' },
      { id: 2, kind: 'error', message: 'Broke' },
    ]);
    const toasts = Array.from(root().querySelectorAll('.toast'));
    expect(toasts).toHaveLength(2);
    expect(toasts[0].classList.contains('kind-warning')).toBe(true);
    expect(toasts[1].textContent).toContain('Broke');
  });

  it('emits the id when dismissed', async () => {
    await render([{ id: 7, kind: 'info', message: 'Hi' }]);
    const ids: number[] = [];
    fixture.componentInstance.dismissed.subscribe((id) => ids.push(id));
    root().querySelector<HTMLButtonElement>('button.close')?.click();
    expect(ids).toEqual([7]);
  });
});
