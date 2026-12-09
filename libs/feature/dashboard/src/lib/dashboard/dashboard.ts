import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { RouterLink } from '@angular/router';
import { AiConfigStore, CatalogueRepositoryService } from '@ops/shared/data-access';
import { computeDashboardKpis } from '@ops/shared/domain';
import { UiKpiTileComponent } from '@ops/shared/ui';

/** Landing route: a live KPI strip over the catalogue, home layout and AI provider mode. */
@Component({
  selector: 'ops-dashboard',
  imports: [UiKpiTileComponent, RouterLink],
  templateUrl: './dashboard.html',
  styleUrl: './dashboard.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Dashboard {
  private readonly repo = inject(CatalogueRepositoryService);
  private readonly config = inject(AiConfigStore);

  protected readonly kpis = computed(() =>
    computeDashboardKpis(this.repo.mediaItems(), this.repo.homeSections(), this.config.effectiveMode()),
  );
  protected readonly aiModeLabel = computed(() => (this.kpis().aiMode === 'byok' ? 'Live BYOK' : 'Smart Mock'));
  protected readonly aiModeHint = computed(() =>
    this.kpis().aiMode === 'byok' ? 'Requests use your own key' : 'Local heuristics, no network',
  );
  protected readonly averageLabel = computed(() => {
    const avg = this.kpis().averageReadiness;
    return avg === null ? '—' : `${avg}%`;
  });
}
