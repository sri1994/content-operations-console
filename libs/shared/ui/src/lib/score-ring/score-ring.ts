import { ChangeDetectionStrategy, Component, computed, input } from '@angular/core';

export type ScoreLevel = 'low' | 'mid' | 'high';

const RADIUS = 42;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

export function scoreLevel(score: number): ScoreLevel {
  if (score >= 80) return 'high';
  if (score >= 50) return 'mid';
  return 'low';
}

@Component({
  selector: 'ops-score-ring',
  templateUrl: './score-ring.html',
  styleUrl: './score-ring.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiScoreRingComponent {
  readonly score = input.required<number>();
  readonly size = input<number>(64);
  readonly label = input<string>('Readiness');

  protected readonly radius = RADIUS;
  protected readonly circumference = CIRCUMFERENCE;

  /** Clamped to 0–100 and rounded; NaN becomes 0. */
  readonly value = computed(() => {
    const s = this.score();
    return Number.isFinite(s) ? Math.round(Math.min(100, Math.max(0, s))) : 0;
  });
  readonly level = computed(() => scoreLevel(this.value()));
  readonly dashOffset = computed(() => CIRCUMFERENCE * (1 - this.value() / 100));
  protected readonly ariaLabel = computed(() => `${this.label()}: ${this.value()} out of 100`);
}
