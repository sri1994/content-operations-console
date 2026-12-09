import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { HomeLayoutStore } from '@ops/shared/data-access';
import { MediaItem } from '@ops/shared/domain';
import { UiBadgeComponent } from '@ops/shared/ui';

/** Edits the selected section: title, type-specific fields and its curated media. */
@Component({
  selector: 'ops-section-config-panel',
  imports: [UiBadgeComponent],
  templateUrl: './section-config-panel.html',
  styleUrl: './section-config-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionConfigPanel {
  protected readonly store = inject(HomeLayoutStore);
  protected readonly search = signal('');

  protected readonly section = this.store.selectedSection;

  protected readonly assigned = computed<MediaItem[]>(() => {
    const byId = new Map(this.store.media().map((m) => [m.id, m]));
    return (this.section()?.mediaIds ?? []).flatMap((id) => byId.get(id) ?? []);
  });

  /** Everything not yet assigned. Drafts and in-review titles are previewable; the page warns on go-live. */
  protected readonly candidates = computed<MediaItem[]>(() => {
    const taken = new Set(this.section()?.mediaIds ?? []);
    const q = this.search().trim().toLowerCase();
    return this.store
      .media()
      .filter((m) => !taken.has(m.id) && (q === '' || m.title.toLowerCase().includes(q)));
  });

  protected text(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected setNumber(id: string, key: 'columns' | 'rotationSeconds', event: Event, min: number, max: number): void {
    const raw = this.text(event).trim();
    const n = Number(raw);
    if (raw === '' || !Number.isFinite(n)) return;
    this.store.patchConfig(id, { [key]: Math.min(max, Math.max(min, Math.round(n))) });
  }

  protected setCardSize(id: string, event: Event): void {
    const v = this.text(event);
    if (v === 'SMALL' || v === 'MEDIUM' || v === 'LARGE') this.store.patchConfig(id, { cardSize: v });
  }
}
