import { ComponentFixture, TestBed } from '@angular/core/testing';
import { scoreLevel, UiScoreRingComponent } from './score-ring';

describe('UiScoreRingComponent', () => {
  let fixture: ComponentFixture<UiScoreRingComponent>;

  function render(score: number, extra: Record<string, unknown> = {}): SVGElement {
    fixture.componentRef.setInput('score', score);
    Object.entries(extra).forEach(([k, v]) => fixture.componentRef.setInput(k, v));
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('svg') as SVGElement;
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiScoreRingComponent);
  });

  it.each([
    [0, 'low'],
    [49, 'low'],
    [50, 'mid'],
    [79, 'mid'],
    [80, 'high'],
    [100, 'high'],
  ])('score %i maps to level %s', (score, level) => {
    expect(scoreLevel(score)).toBe(level);
    expect(render(score).classList).toContain(`level-${level}`);
  });

  it('renders the rounded score text and aria label', () => {
    const svg = render(72.6);
    expect(svg.querySelector('.value')?.textContent?.trim()).toBe('73');
    expect(svg.getAttribute('aria-label')).toBe('Readiness: 73 out of 100');
    expect(svg.getAttribute('role')).toBe('img');
  });

  it('clamps scores outside 0–100', () => {
    expect(render(-10).querySelector('.value')?.textContent?.trim()).toBe('0');
    expect(render(150).querySelector('.value')?.textContent?.trim()).toBe('100');
  });

  it('treats NaN and Infinity as 0', () => {
    expect(render(NaN).querySelector('.value')?.textContent?.trim()).toBe('0');
    expect(render(Infinity).querySelector('.value')?.textContent?.trim()).toBe('0');
  });

  it('computes the dash offset from the score', () => {
    render(100);
    expect(fixture.componentInstance.dashOffset()).toBeCloseTo(0);
    render(0);
    const full = 2 * Math.PI * 42;
    expect(fixture.componentInstance.dashOffset()).toBeCloseTo(full);
    render(50);
    expect(fixture.componentInstance.dashOffset()).toBeCloseTo(full / 2);
  });

  it('applies size and custom label', () => {
    const svg = render(60, { size: 120, label: 'AI score' });
    expect(svg.getAttribute('width')).toBe('120');
    expect(svg.getAttribute('height')).toBe('120');
    expect(svg.getAttribute('aria-label')).toBe('AI score: 60 out of 100');
  });
});
