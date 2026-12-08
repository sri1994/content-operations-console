import { ComponentFixture, TestBed } from '@angular/core/testing';
import { CatalogueRepositoryService, CurrentUserStore } from '@ops/shared/data-access';
import { UserRole, WorkflowState } from '@ops/shared/domain';
import { WorkflowQueuePage } from './workflow-queue-page';

describe('WorkflowQueuePage', () => {
  let fixture: ComponentFixture<WorkflowQueuePage>;
  let repo: CatalogueRepositoryService;
  let user: CurrentUserStore;
  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const cards = (): HTMLElement[] => Array.from(root().querySelectorAll('article.card'));
  const column = (label: string): HTMLElement => {
    const el = root().querySelector<HTMLElement>(`section.column[aria-label="${label}"]`);
    if (!el) throw new Error(`no column ${label}`);
    return el;
  };
  const press = (label: string): void => {
    const b = Array.from(root().querySelectorAll<HTMLButtonElement>('.filters button')).find((x) =>
      x.textContent?.includes(label),
    );
    b?.click();
  };

  async function create(role: UserRole): Promise<void> {
    user.setRole(role);
    fixture = TestBed.createComponent(WorkflowQueuePage);
    await fixture.whenStable();
  }

  const count = (state: WorkflowState): number =>
    repo.mediaItems().filter((m) => m.workflowState === state).length;

  beforeEach(() => {
    localStorage.clear();
    TestBed.resetTestingModule();
    user = TestBed.inject(CurrentUserStore);
    repo = TestBed.inject(CatalogueRepositoryService);
  });

  it('groups every item under its workflow state', async () => {
    await create('EDITOR');
    expect(cards()).toHaveLength(repo.mediaItems().length);
    expect(column('Draft').querySelectorAll('article')).toHaveLength(count('DRAFT'));
    expect(column('In Review').querySelectorAll('article')).toHaveLength(count('IN_REVIEW'));
    expect(column('Published').querySelectorAll('article')).toHaveLength(count('PUBLISHED'));
  });

  it('renders a readiness ring per card', async () => {
    await create('EDITOR');
    expect(root().querySelectorAll('ops-score-ring')).toHaveLength(cards().length);
  });

  it('filters to a single state', async () => {
    await create('EDITOR');
    press('In Review');
    await fixture.whenStable();
    expect(root().querySelectorAll('section.column')).toHaveLength(1);
    expect(cards()).toHaveLength(count('IN_REVIEW'));
    press('All');
    await fixture.whenStable();
    expect(root().querySelectorAll('section.column')).toHaveLength(3);
  });

  it('shows an empty message when the catalogue is empty', async () => {
    localStorage.setItem('ops.catalogue.v1.media', '[]');
    TestBed.resetTestingModule();
    user = TestBed.inject(CurrentUserStore);
    await create('EDITOR');
    expect(root().textContent).toContain('No titles in this state.');
  });

  it('offers an editor only submit, on drafts', async () => {
    await create('EDITOR');
    const labels = Array.from(root().querySelectorAll('.bar button.act')).map((b) => b.textContent?.trim());
    expect(labels.length).toBeGreaterThan(0);
    expect(new Set(labels)).toEqual(new Set(['Submit for review']));
    expect(column('In Review').querySelectorAll('.bar button.act')).toHaveLength(0);
  });

  it('submits a draft for review and reports it', async () => {
    await create('EDITOR');
    const before = count('DRAFT');
    column('Draft').querySelector<HTMLButtonElement>('.bar button.act')?.click();
    await fixture.whenStable();
    expect(count('DRAFT')).toBe(before - 1);
    expect(root().querySelector('.message')?.textContent).toContain('moved to In Review');
  });

  it('shows a blocked approve with its reason for a senior editor on a low-score item', async () => {
    const low = repo.mediaItems().find((m) => m.workflowState === 'IN_REVIEW');
    if (!low) throw new Error('no in-review seed');
    user.setRole('ADMIN');
    repo.update(low.id, { tags: [], keywords: [], highlights: [], genres: [], posterUrl: '' });
    await create('SENIOR_EDITOR');
    const approve = Array.from(column('In Review').querySelectorAll<HTMLButtonElement>('.bar button.act')).find((b) =>
      b.textContent?.includes('Approve'),
    );
    expect(approve?.disabled).toBe(true);
    expect(column('In Review').textContent).toContain('below 60');
  });

  it('toggles and renders the audit trail for an item', async () => {
    await create('SENIOR_EDITOR');
    const published = column('Published').querySelector<HTMLElement>('article');
    expect(published?.querySelector('ops-audit-trail-timeline')).toBeNull();
    published?.querySelector<HTMLButtonElement>('button.link')?.click();
    await fixture.whenStable();
    expect(published?.querySelector('ops-audit-trail-timeline')).not.toBeNull();
    published?.querySelector<HTMLButtonElement>('button.link')?.click();
    await fixture.whenStable();
    expect(published?.querySelector('ops-audit-trail-timeline')).toBeNull();
  });

  it('updates the columns when the role changes', async () => {
    await create('EDITOR');
    expect(column('In Review').querySelectorAll('.bar button.act')).toHaveLength(0);
    user.setRole('SENIOR_EDITOR');
    await fixture.whenStable();
    expect(column('In Review').querySelectorAll('.bar button.act').length).toBeGreaterThan(0);
  });
});
