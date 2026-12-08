import { DatePipe } from '@angular/common';
import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { AuditLogEntry, USER_ROLE_LABELS } from '@ops/shared/domain';
import { UiBadgeComponent } from '../badge/badge';

/** Chronological (oldest first) history of workflow state changes. Pure presentation. */
@Component({
  selector: 'ops-audit-trail-timeline',
  imports: [DatePipe, UiBadgeComponent],
  templateUrl: './audit-trail-timeline.html',
  styleUrl: './audit-trail-timeline.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiAuditTrailTimelineComponent {
  readonly entries = input.required<readonly AuditLogEntry[]>();

  protected readonly roleLabels = USER_ROLE_LABELS;
  protected readonly sorted = computed(() => [...this.entries()].sort((a, b) => a.at.localeCompare(b.at)));
}
