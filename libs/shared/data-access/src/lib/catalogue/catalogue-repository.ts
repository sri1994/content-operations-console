import { Injectable, computed, inject, signal } from '@angular/core';
import {
  AUDIT_ACTIONS,
  AuditAction,
  AuditLogEntry,
  HOME_SECTION_TYPES,
  HomeSection,
  MEDIA_TYPES,
  READINESS_THRESHOLD,
  MediaItem,
  USER_ROLES,
  WORKFLOW_STATES,
  WorkflowState,
  canEditMedia,
  canManageHomeLayout,
  canResetDemoData,
  TransitionDenial,
  evaluateTransition,
  readinessScoreOf,
} from '@ops/shared/domain';
import { CurrentUserStore } from '../current-user.store';
import { createSeedAuditLogs, createSeedHomeSections, createSeedMedia } from './seed-catalogue';

export const STORAGE_KEYS = {
  media: 'ops.catalogue.v2.media',
  home: 'ops.catalogue.v2.home',
  audit: 'ops.catalogue.v2.audit',
} as const;

export const AUDIT_LOG_LIMIT = 200;

export class PermissionDeniedError extends Error {
  constructor(
    message: string,
    /** Set for workflow transitions: why the move was refused. */
    readonly denial?: TransitionDenial,
  ) {
    super(message);
    this.name = 'PermissionDeniedError';
  }
}

/** A transition was refused by a workflow rule other than role/permission (missing note, quality gate). */
export class WorkflowRuleError extends Error {
  constructor(
    readonly denial: TransitionDenial,
    message: string,
  ) {
    super(message);
    this.name = 'WorkflowRuleError';
  }
}

export interface TransitionOptions {
  /** Mandatory for rejections and quality-gate overrides. */
  note?: string;
  /** ADMIN only: publish below the readiness threshold. */
  overrideGate?: boolean;
}

export class NotFoundError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NotFoundError';
  }
}

export type NewMediaItem = Omit<MediaItem, 'id' | 'updatedAt' | 'workflowState'>;
export type MediaPatch = Partial<Omit<MediaItem, 'id' | 'workflowState' | 'updatedAt'>>;

let idCounter = 0;
export function generateId(prefix: string): string {
  idCounter += 1;
  return `${prefix}-${Date.now().toString(36)}${idCounter.toString(36)}${Math.random()
    .toString(36)
    .slice(2, 6)}`;
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;
const isStringArray = (v: unknown): v is string[] =>
  Array.isArray(v) && v.every((x) => typeof x === 'string');
const includes = <T extends string>(list: readonly T[], v: unknown): v is T =>
  typeof v === 'string' && (list as readonly string[]).includes(v);

function isMediaItem(v: unknown): v is MediaItem {
  return (
    isRecord(v) &&
    typeof v['id'] === 'string' &&
    typeof v['title'] === 'string' &&
    includes(MEDIA_TYPES, v['type']) &&
    includes(WORKFLOW_STATES, v['workflowState']) &&
    typeof v['releaseYear'] === 'number' &&
    typeof v['ageRating'] === 'string' &&
    isStringArray(v['genres']) &&
    isStringArray(v['tags']) &&
    isStringArray(v['keywords'])
  );
}

function isHomeSection(v: unknown): v is HomeSection {
  return (
    isRecord(v) &&
    typeof v['id'] === 'string' &&
    includes(HOME_SECTION_TYPES, v['type']) &&
    typeof v['order'] === 'number' &&
    typeof v['visible'] === 'boolean' &&
    isStringArray(v['mediaIds']) &&
    isRecord(v['config'])
  );
}

function isAuditEntry(v: unknown): v is AuditLogEntry {
  return (
    isRecord(v) &&
    typeof v['id'] === 'string' &&
    typeof v['at'] === 'string' &&
    typeof v['summary'] === 'string' &&
    includes(AUDIT_ACTIONS, v['action']) &&
    includes(USER_ROLES, v['actor'])
  );
}

function loadList<T>(key: string, guard: (v: unknown) => v is T, fallback: () => T[]): T[] {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback();
    const parsed: unknown = JSON.parse(raw);
    if (Array.isArray(parsed) && parsed.every(guard)) return parsed;
  } catch {
    // Unavailable storage or corrupt JSON: fall through to the seed.
  }
  return fallback();
}

/** Signal-backed catalogue store persisted to localStorage. Permissions are enforced here, not only in the UI. */
@Injectable({ providedIn: 'root' })
export class CatalogueRepositoryService {
  private readonly user = inject(CurrentUserStore);

  private readonly _media = signal<readonly MediaItem[]>(
    loadList(STORAGE_KEYS.media, isMediaItem, createSeedMedia),
  );
  private readonly _home = signal<readonly HomeSection[]>(
    loadList(STORAGE_KEYS.home, isHomeSection, createSeedHomeSections),
  );
  private readonly _audit = signal<readonly AuditLogEntry[]>(
    loadList(STORAGE_KEYS.audit, isAuditEntry, createSeedAuditLogs),
  );

  readonly mediaItems = this._media.asReadonly();
  /** Sorted by `order`. */
  readonly homeSections = computed(() => [...this._home()].sort((a, b) => a.order - b.order));
  /** Newest first. */
  readonly auditLogs = this._audit.asReadonly();

  getById(id: string): MediaItem | undefined {
    return this._media().find((m) => m.id === id);
  }

  create(input: NewMediaItem): MediaItem {
    this.require(canEditMedia(this.user.role(), 'DRAFT'), 'create content');
    const item: MediaItem = {
      ...input,
      id: generateId('m'),
      workflowState: 'DRAFT',
      updatedAt: new Date().toISOString(),
    };
    this.apply({ media: [...this._media(), item] }, 'CREATE', `Created "${item.title}"`, item.id);
    return item;
  }

  update(id: string, patch: MediaPatch): MediaItem {
    const current = this.mustGet(id);
    this.require(canEditMedia(this.user.role(), current.workflowState), `edit ${current.workflowState} content`);
    const merged: MediaItem = { ...current, ...patch, updatedAt: new Date().toISOString() };
    // The score is always derived from the stored fields; a caller-supplied value is ignored.
    const updated: MediaItem = { ...merged, readinessScore: readinessScoreOf(merged) };
    this.apply(
      { media: this._media().map((m) => (m.id === id ? updated : m)) },
      'UPDATE',
      `Updated "${updated.title}"`,
      id,
    );
    return updated;
  }

  remove(id: string): void {
    const current = this.mustGet(id);
    this.require(canEditMedia(this.user.role(), current.workflowState), `delete ${current.workflowState} content`);
    this.apply(
      {
        media: this._media().filter((m) => m.id !== id),
        home: this._home().map((s) => ({ ...s, mediaIds: s.mediaIds.filter((x) => x !== id) })),
      },
      'DELETE',
      `Deleted "${current.title}"`,
      id,
    );
  }

  transition(id: string, to: WorkflowState, options: TransitionOptions = {}): MediaItem {
    const current = this.mustGet(id);
    const from = current.workflowState;
    const result = evaluateTransition({
      role: this.user.role(),
      from,
      to,
      readinessScore: current.readinessScore,
      note: options.note,
      overrideGate: options.overrideGate,
    });
    if (!result.ok) this.deny(result.denial, from, to, current.readinessScore);
    const note = options.note?.trim();
    const updated: MediaItem = { ...current, workflowState: to, updatedAt: new Date().toISOString() };
    this.apply(
      { media: this._media().map((m) => (m.id === id ? updated : m)) },
      'TRANSITION',
      `Moved "${current.title}" ${from} → ${to}${result.overrodeGate ? ' (quality gate overridden)' : ''}`,
      id,
      {
        from,
        to,
        ...(note ? { note } : {}),
        ...(result.overrodeGate ? { overrodeGate: true } : {}),
      },
    );
    return updated;
  }

  /** Adds items as DRAFTs, regardless of the state they arrive in. */
  addMany(items: readonly MediaItem[]): void {
    this.require(canEditMedia(this.user.role(), 'DRAFT'), 'import content');
    if (items.length === 0) return;
    const drafts = items.map((m) => ({ ...m, workflowState: 'DRAFT' as const }));
    this.apply({ media: [...this._media(), ...drafts] }, 'IMPORT', `Imported ${drafts.length} title(s)`);
  }

  saveHomeSections(sections: readonly HomeSection[]): void {
    this.require(canManageHomeLayout(this.user.role()), 'manage the home layout');
    const known = new Set(this._media().map((m) => m.id));
    const unknown = sections.flatMap((s) => s.mediaIds).find((id) => !known.has(id));
    if (unknown !== undefined) throw new NotFoundError(`Unknown media id in home layout: ${unknown}`);
    this.apply({ home: [...sections] }, 'UPDATE', `Updated home layout (${sections.length} sections)`);
  }

  /** Restores the seed catalogue, home layout and audit log. ADMIN only. */
  resetDemoData(): void {
    this.require(canResetDemoData(this.user.role()), 'reset demo data');
    this._media.set(createSeedMedia());
    this._home.set(createSeedHomeSections());
    this._audit.set([]);
    this.apply({ audit: createSeedAuditLogs() }, 'RESET', 'Reset demo data to the seed catalogue');
  }

  private mustGet(id: string): MediaItem {
    const item = this.getById(id);
    if (!item) throw new NotFoundError(`Media item not found: ${id}`);
    return item;
  }

  private deny(denial: TransitionDenial, from: WorkflowState, to: WorkflowState, score: number): never {
    switch (denial) {
      case 'NOTE_REQUIRED':
        throw new WorkflowRuleError(denial, 'A note is required for this action');
      case 'READINESS_TOO_LOW':
        throw new WorkflowRuleError(
          denial,
          `Readiness ${Math.round(score)} is below ${READINESS_THRESHOLD}; only an admin can override the quality gate`,
        );
      default:
        throw new PermissionDeniedError(
          `Role ${this.user.role()} may not move content from ${from} to ${to}`,
          denial,
        );
    }
  }

  private require(allowed: boolean, what: string): void {
    if (!allowed) throw new PermissionDeniedError(`Role ${this.user.role()} may not ${what}`);
  }

  /** Applies state changes, appends one audit entry and persists everything synchronously. */
  private apply(
    changes: { media?: readonly MediaItem[]; home?: readonly HomeSection[]; audit?: readonly AuditLogEntry[] },
    action: AuditAction,
    summary: string,
    mediaId?: string,
    extra: Pick<AuditLogEntry, 'from' | 'to' | 'note' | 'overrodeGate'> = {},
  ): void {
    if (changes.media) this._media.set(changes.media);
    if (changes.home) this._home.set(changes.home);
    const base = changes.audit ?? this._audit();
    const entry: AuditLogEntry = {
      id: generateId('al'),
      at: new Date().toISOString(),
      actor: this.user.role(),
      action,
      summary,
      ...(mediaId ? { mediaId } : {}),
      ...extra,
    };
    this._audit.set([entry, ...base].slice(0, AUDIT_LOG_LIMIT));
    this.persist();
  }

  private persist(): void {
    try {
      localStorage.setItem(STORAGE_KEYS.media, JSON.stringify(this._media()));
      localStorage.setItem(STORAGE_KEYS.home, JSON.stringify(this._home()));
      localStorage.setItem(STORAGE_KEYS.audit, JSON.stringify(this._audit()));
    } catch {
      // Quota or unavailable storage: the in-memory state remains authoritative.
    }
  }
}
