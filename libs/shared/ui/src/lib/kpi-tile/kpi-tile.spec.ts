import { TestBed } from '@angular/core/testing';
import { UiKpiTileComponent } from './kpi-tile';

describe('UiKpiTileComponent', () => {
  async function render(inputs: Record<string, unknown>): Promise<HTMLElement> {
    await TestBed.configureTestingModule({ imports: [UiKpiTileComponent] }).compileComponents();
    const fixture = TestBed.createComponent(UiKpiTileComponent);
    for (const [k, v] of Object.entries(inputs)) fixture.componentRef.setInput(k, v);
    await fixture.whenStable();
    return fixture.nativeElement as HTMLElement;
  }

  it('shows the label and value', async () => {
    const el = await render({ label: 'Total Titles', value: 18 });
    expect(el.querySelector('.label')?.textContent).toBe('Total Titles');
    expect(el.querySelector('.value')?.textContent).toBe('18');
  });

  it('renders zero and text values', async () => {
    expect((await render({ label: 'x', value: 0 })).querySelector('.value')?.textContent).toBe('0');
  });

  it('omits the hint when empty and applies the tone class', async () => {
    TestBed.resetTestingModule();
    const el = await render({ label: 'Draft', value: 3, tone: 'draft' });
    expect(el.querySelector('.hint')).toBeNull();
    expect(el.querySelector('.value')?.classList.contains('tone-draft')).toBe(true);
  });

  it('shows the hint when provided', async () => {
    TestBed.resetTestingModule();
    const el = await render({ label: 'AI', value: 'Smart Mock', hint: 'No key set' });
    expect(el.querySelector('.hint')?.textContent).toBe('No key set');
  });
});
