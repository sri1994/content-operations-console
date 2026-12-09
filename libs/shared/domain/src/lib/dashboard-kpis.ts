import { AiProviderMode } from './ai-provider-config';
import { HomeSection } from './home-section';
import { MediaItem } from './media-item';
import { WORKFLOW_STATES, WorkflowState } from './workflow-state';

export interface DashboardKpis {
  totalTitles: number;
  byState: Readonly<Record<WorkflowState, number>>;
  /** Whole-number mean of stored readiness scores; `null` when there are no titles. */
  averageReadiness: number | null;
  /** Visible content rails on the home layout. */
  activeRails: number;
  aiMode: AiProviderMode;
}

/** Pure roll-up for the executive dashboard. Non-finite readiness values are ignored. */
export function computeDashboardKpis(
  items: readonly MediaItem[],
  sections: readonly HomeSection[],
  aiMode: AiProviderMode,
): DashboardKpis {
  const byState = Object.fromEntries(WORKFLOW_STATES.map((s) => [s, 0])) as Record<WorkflowState, number>;
  let sum = 0;
  let scored = 0;
  for (const item of items) {
    if (item.workflowState in byState) byState[item.workflowState]++;
    if (Number.isFinite(item.readinessScore)) {
      sum += item.readinessScore;
      scored++;
    }
  }
  return {
    totalTitles: items.length,
    byState,
    averageReadiness: scored === 0 ? null : Math.round(sum / scored),
    activeRails: sections.filter((s) => s.type === 'CONTENT_RAIL' && s.visible).length,
    aiMode,
  };
}
