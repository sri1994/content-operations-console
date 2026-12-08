import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { AI_OPERATIONS_PORT, AiConfigStore, CatalogueRepositoryService } from '@ops/shared/data-access';
import { MediaItem } from '@ops/shared/domain';
import { UiBadgeComponent, UiScoreRingComponent } from '@ops/shared/ui';
import { QualityReportDrawer } from './quality-report-drawer';

/** AI Studio: pick a title to open its advisory quality report, or check the whole catalogue. */
@Component({
  selector: 'ops-ai-studio',
  imports: [UiBadgeComponent, UiScoreRingComponent, QualityReportDrawer],
  templateUrl: './ai-studio.html',
  styleUrl: './ai-studio.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AiStudio {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly ai = inject(AI_OPERATIONS_PORT);
  private readonly config = inject(AiConfigStore);
  /** Bumped when a new batch starts, so an older batch stops writing scores. */
  private batch = 0;

  protected readonly items = this.repo.mediaItems;
  protected readonly mode = this.config.effectiveMode;
  protected readonly selectedId = signal<string | null>(null);
  protected readonly drawerOpen = signal(false);
  /** Last advisory score per title. */
  protected readonly scores = signal<Readonly<Record<string, number>>>({});
  protected readonly checkingAll = signal(false);
  protected readonly progress = signal(0);
  protected readonly average = computed(() => {
    const values = Object.values(this.scores());
    return values.length === 0 ? null : Math.round(values.reduce((a, b) => a + b, 0) / values.length);
  });

  protected open(item: MediaItem): void {
    this.selectedId.set(item.id);
    this.drawerOpen.set(true);
  }

  protected close(): void {
    this.drawerOpen.set(false);
  }

  protected onEvaluated(e: { id: string; score: number }): void {
    this.scores.update((s) => ({ ...s, [e.id]: e.score }));
  }

  protected async checkAll(): Promise<void> {
    if (this.checkingAll()) return;
    const run = ++this.batch;
    const all = [...this.repo.mediaItems()];
    this.checkingAll.set(true);
    this.progress.set(0);
    for (const item of all) {
      try {
        const report = await this.ai.evaluateQuality(item, all);
        if (run !== this.batch) return;
        this.onEvaluated({ id: item.id, score: report.score });
      } catch {
        // One failed title must not stop the batch. It simply keeps no score.
        if (run !== this.batch) return;
      }
      this.progress.update((n) => n + 1);
    }
    this.checkingAll.set(false);
  }
}
