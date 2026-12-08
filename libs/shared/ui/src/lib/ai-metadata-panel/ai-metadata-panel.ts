import { ChangeDetectionStrategy, Component, computed, effect, input, output, signal, untracked } from '@angular/core';
import {
  AI_TONES,
  AiMetadataCurrent,
  AiMetadataDecisions,
  AiMetadataFieldKey,
  AiMetadataPatch,
  AiMetadataSuggestion,
  AiProviderMode,
  AiTone,
  FieldDecision,
  FieldDecisionStatus,
  FieldDiff,
  MetadataFieldValue,
  buildDiff,
  parseListText,
  patchSize,
  resolvePatch,
} from '@ops/shared/domain';

export type AiPanelStatus = 'idle' | 'loading' | 'ready' | 'error';

export interface AiGenerateRequest {
  notes: string;
  tone: AiTone;
}

const MODE_LABELS: Readonly<Record<AiProviderMode, string>> = { mock: 'Smart Mock', byok: 'Live BYOK' };
const STATUS_LABELS: Readonly<Record<FieldDecisionStatus, string>> = {
  pending: 'Pending',
  accepted: 'Accepted',
  edited: 'Edited',
  rejected: 'Rejected',
};

interface EditState {
  key: AiMetadataFieldKey;
  text: string;
}

interface Row {
  diff: FieldDiff;
  status: FieldDecisionStatus;
  /** What would be applied: the edited value if there is one, else the suggestion. */
  shown: MetadataFieldValue;
}

/**
 * Current vs AI-suggested comparison with per-field Accept / Edit / Reject. Pure presentation:
 * the host runs the AI call, passes `status` and `suggestion`, and writes the emitted patch to
 * its draft. Fields left pending or rejected are never part of the patch.
 */
@Component({
  selector: 'ops-ai-metadata-panel',
  templateUrl: './ai-metadata-panel.html',
  styleUrl: './ai-metadata-panel.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class UiAiMetadataPanelComponent {
  readonly title = input<string>('');
  readonly current = input<AiMetadataCurrent>({});
  /** The mode that will answer: `Smart Mock` or `Live BYOK`. */
  readonly mode = input<AiProviderMode>('mock');
  readonly status = input<AiPanelStatus>('idle');
  readonly suggestion = input<AiMetadataSuggestion | null>(null);
  readonly errorMessage = input<string>('');
  /** Options for the age-rating editor. */
  readonly ageRatings = input<readonly string[]>([]);
  /** Read-only hosts can look but not generate or apply. */
  readonly disabled = input<boolean>(false);

  readonly generate = output<AiGenerateRequest>();
  readonly applied = output<AiMetadataPatch>();

  protected readonly tones = AI_TONES;
  protected readonly notes = signal('');
  protected readonly tone = signal<AiTone>('neutral');
  protected readonly decisions = signal<AiMetadataDecisions>({});
  protected readonly editing = signal<EditState | null>(null);

  protected readonly modeLabel = computed(() => MODE_LABELS[this.mode()]);
  protected readonly loading = computed(() => this.status() === 'loading');
  protected readonly diffs = computed(() => {
    const s = this.suggestion();
    return s ? buildDiff(this.current(), s) : [];
  });
  protected readonly rows = computed<Row[]>(() => {
    const decisions = this.decisions();
    return this.diffs().map((diff) => {
      const d = decisions[diff.key];
      const status: FieldDecisionStatus = diff.changed ? (d?.status ?? 'pending') : 'pending';
      const shown = status === 'edited' && d?.edited !== undefined ? d.edited : diff.suggested;
      return { diff, status, shown };
    });
  });
  protected readonly patch = computed(() => resolvePatch(this.diffs(), this.decisions()));
  protected readonly selectedCount = computed(() => patchSize(this.patch()));
  protected readonly changedCount = computed(() => this.diffs().filter((d) => d.changed).length);
  /** Live BYOK was chosen but the local mock answered. */
  protected readonly fellBack = computed(() => this.mode() === 'byok' && this.suggestion()?.source === 'mock');
  protected readonly confidencePct = computed(() => Math.round((this.suggestion()?.confidence ?? 0) * 100));
  protected readonly skeletonRows = [0, 1, 2, 3];

  constructor() {
    // A new suggestion (or none) starts a clean review: decisions never carry over.
    effect(() => {
      this.suggestion();
      untracked(() => {
        this.decisions.set({});
        this.editing.set(null);
      });
    });
  }

  protected statusLabel(s: FieldDecisionStatus): string {
    return STATUS_LABELS[s];
  }

  protected asList(v: MetadataFieldValue): string[] {
    return Array.isArray(v) ? v : v === '' ? [] : [v];
  }

  protected asText(v: MetadataFieldValue): string {
    return Array.isArray(v) ? v.join(', ') : v;
  }

  protected ratingOptions(): string[] {
    const e = this.editing();
    const options = [...this.ageRatings()];
    return e && e.text !== '' && !options.includes(e.text) ? [...options, e.text] : options;
  }

  protected onNotes(event: Event): void {
    this.notes.set((event.target as HTMLTextAreaElement).value);
  }

  protected onTone(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const tone = AI_TONES.find((t) => t === value);
    if (tone) this.tone.set(tone);
  }

  protected onGenerate(): void {
    if (this.disabled() || this.loading()) return;
    this.generate.emit({ notes: this.notes().trim(), tone: this.tone() });
  }

  private setDecision(key: AiMetadataFieldKey, decision: FieldDecision | null): void {
    this.decisions.update((all) => {
      const next = { ...all };
      if (decision) next[key] = decision;
      else delete next[key];
      return next;
    });
  }

  /** Accept or reject; choosing the same status again goes back to pending. */
  protected toggle(row: Row, status: 'accepted' | 'rejected'): void {
    if (this.disabled() || !row.diff.changed) return;
    if (this.editing()?.key === row.diff.key) this.editing.set(null);
    this.setDecision(row.diff.key, row.status === status ? null : { status });
  }

  protected acceptAllChanged(): void {
    if (this.disabled()) return;
    this.editing.set(null);
    this.decisions.update((all) => {
      const next: Partial<Record<AiMetadataFieldKey, FieldDecision>> = { ...all };
      for (const d of this.diffs()) {
        // Deliberate edits are kept; everything else changed is accepted.
        if (d.changed && next[d.key]?.status !== 'edited') next[d.key] = { status: 'accepted' };
      }
      return next;
    });
  }

  protected reset(): void {
    this.decisions.set({});
    this.editing.set(null);
  }

  protected startEdit(row: Row): void {
    if (this.disabled() || !row.diff.changed) return;
    const { kind } = row.diff;
    this.editing.set({ key: row.diff.key, text: kind === 'list' ? this.asList(row.shown).join('\n') : this.asText(row.shown) });
  }

  protected onEditInput(event: Event): void {
    const text = (event.target as HTMLTextAreaElement | HTMLSelectElement).value;
    this.editing.update((e) => (e ? { ...e, text } : e));
  }

  protected saveEdit(row: Row): void {
    const e = this.editing();
    if (!e || e.key !== row.diff.key) return;
    const edited: MetadataFieldValue = row.diff.kind === 'list' ? parseListText(e.text) : e.text.trim();
    this.setDecision(e.key, { status: 'edited', edited });
    this.editing.set(null);
  }

  protected cancelEdit(): void {
    this.editing.set(null);
  }

  protected apply(): void {
    const patch = this.patch();
    if (this.disabled() || patchSize(patch) === 0) return;
    this.applied.emit(patch);
    // The host's draft now holds these values, so the decisions are spent.
    this.decisions.set({});
    this.editing.set(null);
  }
}
