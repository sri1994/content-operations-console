import { ComponentFixture, TestBed } from '@angular/core/testing';
import { UiBadgeComponent } from './badge';

describe('UiBadgeComponent', () => {
  let fixture: ComponentFixture<UiBadgeComponent>;

  function render(value: string, label?: string): HTMLElement {
    fixture.componentRef.setInput('value', value);
    fixture.componentRef.setInput('label', label);
    fixture.detectChanges();
    return fixture.nativeElement.querySelector('.badge') as HTMLElement;
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiBadgeComponent);
  });

  it.each([
    ['DRAFT', 'Draft', 'tone-draft'],
    ['IN_REVIEW', 'In Review', 'tone-review'],
    ['PUBLISHED', 'Published', 'tone-published'],
  ])('renders workflow state %s', (value, text, cls) => {
    const el = render(value);
    expect(el.textContent?.trim()).toBe(text);
    expect(el.classList).toContain(cls);
  });

  it.each([
    ['G', 'tone-published'],
    ['PG', 'tone-info'],
    ['PG-13', 'tone-review'],
    ['R', 'tone-danger'],
    ['TV-MA', 'tone-critical'],
  ])('renders age rating %s', (value, cls) => {
    const el = render(value);
    expect(el.textContent?.trim()).toBe(value);
    expect(el.classList).toContain(cls);
  });

  it.each([
    ['LOW', 'tone-info'],
    ['MEDIUM', 'tone-review'],
    ['HIGH', 'tone-danger'],
    ['CRITICAL', 'tone-critical'],
  ])('renders severity %s', (value, cls) => {
    expect(render(value).classList).toContain(cls);
  });

  it('falls back to neutral tone for unknown values', () => {
    const el = render('NC-17');
    expect(el.classList).toContain('tone-draft');
    expect(el.textContent?.trim()).toBe('NC-17');
  });

  it('handles an empty value', () => {
    const el = render('');
    expect(el.classList).toContain('tone-draft');
    expect(el.textContent?.trim()).toBe('');
  });

  it('label overrides the text but keeps the tone', () => {
    const el = render('PUBLISHED', 'Live');
    expect(el.textContent?.trim()).toBe('Live');
    expect(el.classList).toContain('tone-published');
  });

  it('updates when the value changes', () => {
    render('DRAFT');
    const el = render('PUBLISHED');
    expect(el.classList).toContain('tone-published');
    expect(el.classList).not.toContain('tone-draft');
  });
});
