import { HomeSection } from './home-section';
import { MediaItem } from './media-item';
import { WorkflowState } from './workflow-state';

export const PREVIEW_DEVICES = ['SMART_TV', 'WEB_DESKTOP', 'MOBILE_APP'] as const;

export type PreviewDevice = (typeof PREVIEW_DEVICES)[number];

export interface DeviceFrame {
  label: string;
  /** Logical (unscaled) viewport size in CSS pixels. */
  width: number;
  height: number;
}

export const DEVICE_FRAMES: Readonly<Record<PreviewDevice, DeviceFrame>> = {
  SMART_TV: { label: 'Smart TV', width: 1920, height: 1080 },
  WEB_DESKTOP: { label: 'Web Desktop', width: 1440, height: 900 },
  MOBILE_APP: { label: 'Mobile App', width: 390, height: 844 },
};

export type PublishWarningReason = 'NOT_PUBLISHED' | 'MISSING';

/** A visible section references content that is not safe to show on a live home screen. */
export interface PublishWarning {
  sectionId: string;
  sectionTitle: string;
  mediaId: string;
  /** `null` when the media item no longer exists. */
  mediaTitle: string | null;
  reason: PublishWarningReason;
  state: WorkflowState | null;
}

/** Moves one section and renumbers `order`. Out-of-range or no-op moves return the list unchanged. */
export function reorderSections(
  sections: readonly HomeSection[],
  from: number,
  to: number,
): HomeSection[] {
  const last = sections.length - 1;
  const inRange = (i: number) => Number.isInteger(i) && i >= 0 && i <= last;
  if (!inRange(from) || !inRange(to) || from === to) return [...sections];
  const next = [...sections];
  const [moved] = next.splice(from, 1);
  next.splice(to, 0, moved);
  return renumberSections(next);
}

export function renumberSections(sections: readonly HomeSection[]): HomeSection[] {
  return sections.map((s, order) => (s.order === order ? s : { ...s, order }));
}

/**
 * Warns about unsafe live content: every item in a *visible* section that is
 * not `PUBLISHED` (DRAFT or IN_REVIEW) or no longer exists. Hidden sections are ignored.
 */
export function validateHomeLayout(
  sections: readonly HomeSection[],
  media: readonly MediaItem[],
): PublishWarning[] {
  const byId = new Map(media.map((m) => [m.id, m]));
  const warnings: PublishWarning[] = [];
  for (const section of sections) {
    if (!section.visible) continue;
    for (const mediaId of section.mediaIds) {
      const item = byId.get(mediaId);
      if (!item) {
        warnings.push({
          sectionId: section.id,
          sectionTitle: section.title,
          mediaId,
          mediaTitle: null,
          reason: 'MISSING',
          state: null,
        });
      } else if (item.workflowState !== 'PUBLISHED') {
        warnings.push({
          sectionId: section.id,
          sectionTitle: section.title,
          mediaId,
          mediaTitle: item.title,
          reason: 'NOT_PUBLISHED',
          state: item.workflowState,
        });
      }
    }
  }
  return warnings;
}
