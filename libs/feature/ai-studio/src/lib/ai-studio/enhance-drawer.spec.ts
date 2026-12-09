import { ChangeDetectionStrategy, Component, signal } from '@angular/core';
import { ComponentFixture, TestBed } from '@angular/core/testing';
import {
  AI_OPERATIONS_PORT,
  CatalogueRepositoryService,
  CurrentUserStore,
  MockAiOperationsProvider,
} from '@ops/shared/data-access';
import { AiMetadataSuggestion, AiOperationsPort } from '@ops/shared/domain';
import { EnhanceDrawer } from './enhance-drawer';

@Component({
  imports: [EnhanceDrawer],
  changeDetection: ChangeDetectionStrategy.OnPush,
  template: `<ops-enhance-drawer [open]="open()" [itemId]="id()" (closed)="open.set(false)" />`,
})
class Host {
  open = signal(true);
  id = signal<string | null>('m-001');
}

describe('EnhanceDrawer', () => {
  const realMock = new MockAiOperationsProvider();
  let ai: jest.Mocked<AiOperationsPort>;
  let fixture: ComponentFixture<Host>;
  let repo: CatalogueRepositoryService;

  const root = (): HTMLElement => fixture.nativeElement as HTMLElement;
  const q = (sel: string): HTMLElement | null => root().querySelector<HTMLElement>(sel);
  const button = (text: string): HTMLButtonElement | undefined =>
    Array.from(root().querySelectorAll('button')).find((b) => b.textContent?.includes(text));
  const flush = async (): Promise<void> => {
    fixture.detectChanges();
    await fixture.whenStable();
    await new Promise<void>((r) => setTimeout(r, 0));
    fixture.detectChanges();
    await fixture.whenStable();
  };

  async function setup(role: 'EDITOR' | 'ADMIN' = 'ADMIN'): Promise<void> {
    localStorage.clear();
    sessionStorage.clear();
    ai = {
      generateMetadata: jest.fn((input) => realMock.generateMetadata(input)),
      evaluateQuality: jest.fn(),
    };
    await TestBed.configureTestingModule({
      imports: [Host],
      providers: [{ provide: AI_OPERATIONS_PORT, useValue: ai }],
    }).compileComponents();
    repo = TestBed.inject(CatalogueRepositoryService);
    TestBed.inject(CurrentUserStore).setRole(role);
    fixture = TestBed.createComponent(Host);
    await flush();
  }

  it('renders the panel for the item and does not call the AI until asked', async () => {
    await setup();
    expect(q('aside h2')?.textContent).toContain('AI Enhance:');
    expect(q('ops-ai-metadata-panel')).not.toBeNull();
    expect(ai.generateMetadata).not.toHaveBeenCalled();
  });

  it('renders nothing for an unknown item', async () => {
    await setup();
    fixture.componentInstance.id.set('nope');
    await flush();
    expect(q('aside')).toBeNull();
  });

  it('generates a suggestion from the title and shows it', async () => {
    await setup();
    button('Generate')?.click();
    await flush();
    expect(ai.generateMetadata).toHaveBeenCalledWith(expect.objectContaining({ title: repo.getById('m-001')?.title }));
    expect(q('ops-ai-metadata-panel')?.textContent).toContain('Short synopsis');
  });

  it('shows a fixed error message when generation fails and never leaks the cause', async () => {
    await setup();
    ai.generateMetadata.mockRejectedValue(new Error('secret-vendor-detail'));
    button('Generate')?.click();
    await flush();
    expect(root().textContent).toContain('AI suggestions are unavailable right now');
    expect(root().textContent).not.toContain('secret-vendor-detail');
  });

  it('applies accepted fields through the repository and recomputes readiness', async () => {
    await setup();
    const before = repo.getById('m-001');
    const suggestion: AiMetadataSuggestion = {
      shortSynopsis: 'A brand new short synopsis for the title.',
      longSynopsis: before?.longSynopsis ?? '',
      genres: before?.genres ?? [],
      subgenres: before?.subgenres ?? [],
      tags: before?.tags ?? [],
      keywords: before?.keywords ?? [],
      highlights: before?.highlights ?? [],
      ageRating: before?.ageRating ?? 'PG',
      rationale: 'test',
      confidence: 0.9,
    };
    ai.generateMetadata.mockResolvedValue(suggestion);
    button('Generate')?.click();
    await flush();
    button('Accept all')?.click();
    fixture.detectChanges();
    button('Apply selected')?.click();
    await flush();
    expect(repo.getById('m-001')?.shortSynopsis).toBe('A brand new short synopsis for the title.');
    expect(root().textContent).toContain('Applied 1 field(s)');
  });

  it('is read-only for a role that cannot edit the item', async () => {
    await setup('EDITOR');
    const published = repo.mediaItems().find((m) => m.workflowState === 'PUBLISHED');
    fixture.componentInstance.id.set(published?.id ?? null);
    await flush();
    expect(root().textContent).toContain('Your role cannot edit');
    button('Generate')?.click();
    await flush();
    expect(ai.generateMetadata).not.toHaveBeenCalled();
  });
});
