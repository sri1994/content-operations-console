import { ComponentFixture, TestBed } from '@angular/core/testing';
import { WorkflowActionOption, workflowActionsFor } from '@ops/shared/domain';
import { UiWorkflowActionBarComponent, WorkflowActionSelection } from './workflow-action-bar';

describe('UiWorkflowActionBarComponent', () => {
  let fixture: ComponentFixture<UiWorkflowActionBarComponent>;
  let emitted: WorkflowActionSelection[];
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const buttons = (): HTMLButtonElement[] => Array.from(root().querySelectorAll('.bar button'));
  const byText = (t: string): HTMLButtonElement => {
    const b = buttons().find((x) => x.textContent?.includes(t));
    if (!b) throw new Error(`no button ${t}`);
    return b;
  };

  async function render(actions: readonly WorkflowActionOption[], disabled = false): Promise<void> {
    fixture.componentRef.setInput('actions', actions);
    fixture.componentRef.setInput('disabled', disabled);
    await fixture.whenStable();
  }

  async function typeNote(value: string): Promise<void> {
    const ta = root().querySelector<HTMLTextAreaElement>('textarea');
    if (!ta) throw new Error('no textarea');
    ta.value = value;
    ta.dispatchEvent(new Event('input'));
    await fixture.whenStable();
  }

  beforeEach(() => {
    fixture = TestBed.createComponent(UiWorkflowActionBarComponent);
    emitted = [];
    fixture.componentInstance.actionSelected.subscribe((e) => emitted.push(e));
  });

  it('shows an empty message when the role has no actions', async () => {
    await render([]);
    expect(buttons()).toHaveLength(0);
    expect(root().textContent).toContain('No workflow actions');
  });

  it('emits immediately for actions without a note', async () => {
    await render(workflowActionsFor('EDITOR', 'DRAFT', 80));
    byText('Submit').click();
    expect(emitted).toHaveLength(1);
    expect(emitted[0].option.action).toBe('SUBMIT');
    expect(emitted[0].note).toBeUndefined();
  });

  it('collects a mandatory note before emitting a reject', async () => {
    await render(workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 80));
    byText('Reject').click();
    await fixture.whenStable();
    expect(emitted).toHaveLength(0);
    const confirm = Array.from(root().querySelectorAll<HTMLButtonElement>('.note button')).find((b) =>
      b.textContent?.includes('Confirm'),
    );
    expect(confirm?.disabled).toBe(true);

    await typeNote('   ');
    expect(confirm?.disabled).toBe(true);

    await typeNote('  Needs a better synopsis ');
    expect(confirm?.disabled).toBe(false);
    confirm?.click();
    await fixture.whenStable();
    expect(emitted).toHaveLength(1);
    expect(emitted[0]).toMatchObject({ option: { action: 'REJECT' }, note: 'Needs a better synopsis' });
    expect(root().querySelector('.note')).toBeNull();
  });

  it('cancels a pending note without emitting', async () => {
    await render(workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 80));
    byText('Reject').click();
    await fixture.whenStable();
    root().querySelector<HTMLButtonElement>('.note button')?.click();
    await fixture.whenStable();
    expect(root().querySelector('.note')).toBeNull();
    expect(emitted).toHaveLength(0);
  });

  it('disables a blocked action, shows the reason and never emits', async () => {
    await render(workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 59));
    const approve = byText('Approve');
    expect(approve.disabled).toBe(true);
    expect(root().textContent).toContain('below 60');
    expect(approve.getAttribute('aria-describedby')).toBeTruthy();
    approve.click();
    expect(emitted).toHaveLength(0);
  });

  it('asks an admin for an override justification', async () => {
    await render(workflowActionsFor('ADMIN', 'IN_REVIEW', 20));
    byText('override').click();
    await fixture.whenStable();
    expect(root().textContent).toContain('Override justification');
    await typeNote('Contract deadline');
    Array.from(root().querySelectorAll<HTMLButtonElement>('.note button'))
      .find((b) => b.textContent?.includes('Confirm'))
      ?.click();
    expect(emitted[0]).toMatchObject({ option: { action: 'APPROVE', overrideGate: true }, note: 'Contract deadline' });
  });

  it('ignores clicks and hides nothing when disabled', async () => {
    await render(workflowActionsFor('EDITOR', 'DRAFT', 80), true);
    expect(byText('Submit').disabled).toBe(true);
    byText('Submit').click();
    expect(emitted).toHaveLength(0);
  });

  it('drops a pending note when the action is no longer offered', async () => {
    await render(workflowActionsFor('SENIOR_EDITOR', 'IN_REVIEW', 80));
    byText('Reject').click();
    await fixture.whenStable();
    await render(workflowActionsFor('SENIOR_EDITOR', 'PUBLISHED', 80));
    expect(root().querySelector('.note')).toBeNull();
  });
});
