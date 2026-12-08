import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AuditLogEntry } from '@ops/shared/domain';
import { UiAuditTrailTimelineComponent } from './audit-trail-timeline';

const entry = (over: Partial<AuditLogEntry>): AuditLogEntry => ({
  id: 'a',
  at: '2026-03-01T10:00:00.000Z',
  actor: 'EDITOR',
  action: 'TRANSITION',
  mediaId: 'm1',
  summary: 'Moved',
  from: 'DRAFT',
  to: 'IN_REVIEW',
  ...over,
});

describe('UiAuditTrailTimelineComponent', () => {
  let fixture: ComponentFixture<UiAuditTrailTimelineComponent>;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const items = (): HTMLElement[] => Array.from(root().querySelectorAll('li'));

  async function render(entries: readonly AuditLogEntry[]): Promise<void> {
    fixture.componentRef.setInput('entries', entries);
    await fixture.whenStable();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiAuditTrailTimelineComponent);
  });

  it('shows an empty state', async () => {
    await render([]);
    expect(items()).toHaveLength(0);
    expect(root().textContent).toContain('No state changes');
  });

  it('lists entries oldest first regardless of input order', async () => {
    await render([
      entry({ id: 'late', at: '2026-03-05T10:00:00.000Z', actor: 'SENIOR_EDITOR', from: 'IN_REVIEW', to: 'PUBLISHED' }),
      entry({ id: 'early' }),
    ]);
    const text = items().map((i) => i.textContent ?? '');
    expect(text).toHaveLength(2);
    expect(text[0]).toContain('Editor');
    expect(text[1]).toContain('Senior Editor');
  });

  it('renders the reviewer note and the gate-override marker', async () => {
    await render([
      entry({ from: 'IN_REVIEW', to: 'PUBLISHED', actor: 'ADMIN', note: 'Contract deadline', overrodeGate: true }),
    ]);
    expect(root().querySelector('.note')?.textContent).toContain('Contract deadline');
    expect(root().textContent).toContain('Gate overridden');
  });

  it('falls back to the summary when the entry has no from/to', async () => {
    await render([entry({ from: undefined, to: undefined, summary: 'Legacy move' })]);
    expect(root().textContent).toContain('Legacy move');
    expect(root().querySelector('.note')).toBeNull();
  });

  it('does not mutate its input array', async () => {
    const input = [entry({ id: 'b', at: '2026-03-05T00:00:00.000Z' }), entry({ id: 'a' })];
    await render(input);
    expect(input.map((e) => e.id)).toEqual(['b', 'a']);
  });
});
