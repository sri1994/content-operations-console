import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';
import { WORKFLOW_STATE_LABELS, WORKFLOW_STATES, WorkflowState } from '@ops/shared/domain';

export const AGE_RATINGS = ['G', 'PG', 'PG-13', 'R', 'TV-MA'] as const;
export type AgeRating = (typeof AGE_RATINGS)[number];

export const SEVERITY_LEVELS = ['LOW', 'MEDIUM', 'HIGH', 'CRITICAL'] as const;
export type SeverityLevel = (typeof SEVERITY_LEVELS)[number];

export type BadgeValue = WorkflowState | AgeRating | SeverityLevel;
export type BadgeTone = 'draft' | 'review' | 'published' | 'info' | 'danger' | 'critical';

const RATING_TONES: Readonly<Record<AgeRating, BadgeTone>> = {
  G: 'published',
  PG: 'info',
  'PG-13': 'review',
  R: 'danger',
  'TV-MA': 'critical',
};

const SEVERITY_TONES: Readonly<Record<SeverityLevel, BadgeTone>> = {
  LOW: 'info',
  MEDIUM: 'review',
  HIGH: 'danger',
  CRITICAL: 'critical',
};

const WORKFLOW_TONES: Readonly<Record<WorkflowState, BadgeTone>> = {
  DRAFT: 'draft',
  IN_REVIEW: 'review',
  PUBLISHED: 'published',
};

function isIn<T extends string>(list: readonly T[], value: string): value is T {
  return (list as readonly string[]).includes(value);
}

@Component({
  selector: 'ops-badge',
  templateUrl: './badge.html',
  styleUrl: './badge.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiBadgeComponent {
  /** Unknown values are accepted at runtime and render with the neutral tone. */
  readonly value = input.required<BadgeValue | string>();
  /** Overrides the default text. */
  readonly label = input<string>();

  protected readonly tone = computed<BadgeTone>(() => {
    const v = this.value();
    if (isIn(WORKFLOW_STATES, v)) return WORKFLOW_TONES[v];
    if (isIn(AGE_RATINGS, v)) return RATING_TONES[v];
    if (isIn(SEVERITY_LEVELS, v)) return SEVERITY_TONES[v];
    return 'draft';
  });

  protected readonly text = computed(() => {
    const override = this.label();
    if (override) return override;
    const v = this.value();
    if (isIn(WORKFLOW_STATES, v)) return WORKFLOW_STATE_LABELS[v];
    return v;
  });
}
