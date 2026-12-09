import { CdkDrag, CdkDragHandle, CdkDropList } from '@angular/cdk/drag-drop';
import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  Injector,
  afterNextRender,
  inject,
  signal,
} from '@angular/core';
import { HomeLayoutStore } from '@ops/shared/data-access';
import { HOME_SECTION_TYPES, HomeSection, HomeSectionType } from '@ops/shared/domain';

export const SECTION_TYPE_LABELS: Readonly<Record<HomeSectionType, string>> = {
  HERO_BANNER: 'Hero banner',
  CONTENT_RAIL: 'Content rail',
  GRID: 'Grid',
  PROMO_BANNER: 'Promo banner',
};

export type MoveDirection = 'up' | 'down';

/** Section list: drag-and-drop (grip handle) or keyboard up/down buttons reorder the same store state. */
@Component({
  selector: 'ops-section-sidebar',
  imports: [CdkDropList, CdkDrag, CdkDragHandle],
  templateUrl: './section-sidebar.html',
  styleUrl: './section-sidebar.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class SectionSidebar {
  protected readonly store = inject(HomeLayoutStore);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly injector = inject(Injector);

  protected readonly types = HOME_SECTION_TYPES;
  protected readonly typeLabels = SECTION_TYPE_LABELS;
  /** Screen-reader announcement for the last reorder. */
  protected readonly announcement = signal('');

  protected onDrop(event: { previousIndex: number; currentIndex: number }): void {
    if (event.previousIndex === event.currentIndex) return;
    this.store.reorder(event.previousIndex, event.currentIndex);
    this.announce(this.store.sections()[event.currentIndex]);
  }

  protected move(section: HomeSection, direction: MoveDirection): void {
    if (direction === 'up') this.store.moveUp(section.id);
    else this.store.moveDown(section.id);
    this.announce(this.store.sections().find((s) => s.id === section.id));
    // Moving the row can drop focus; put it back on the same control (or its sibling at an edge).
    afterNextRender(
      () => {
        const query = (d: MoveDirection) =>
          this.host.nativeElement.querySelector<HTMLButtonElement>(`[data-move="${d}-${section.id}"]`);
        const first = query(direction);
        const target = first && !first.disabled ? first : query(direction === 'up' ? 'down' : 'up');
        target?.focus();
      },
      { injector: this.injector },
    );
  }

  protected add(event: Event): void {
    const select = event.target as HTMLSelectElement;
    const type = HOME_SECTION_TYPES.find((t) => t === select.value);
    if (type) this.store.addSection(type);
    select.value = '';
  }

  private announce(section: HomeSection | undefined): void {
    if (!section) return;
    this.announcement.set(`${section.title} moved to position ${section.order + 1} of ${this.store.sections().length}`);
  }
}
