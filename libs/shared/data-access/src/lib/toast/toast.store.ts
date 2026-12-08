import { Injectable, signal } from '@angular/core';
import { ToastKind, ToastMessage } from '@ops/shared/domain';

export const DEFAULT_TOAST_MS = 6000;

/** Non-blocking notifications. Identical messages that are still visible are not stacked. */
@Injectable({ providedIn: 'root' })
export class ToastStore {
  private nextId = 1;
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private readonly _toasts = signal<readonly ToastMessage[]>([]);

  readonly toasts = this._toasts.asReadonly();

  /** `ttlMs` of 0 keeps the toast until dismissed. Returns the toast id. */
  show(message: string, kind: ToastKind = 'info', ttlMs: number = DEFAULT_TOAST_MS): number {
    const existing = this._toasts().find((t) => t.kind === kind && t.message === message);
    if (existing) return existing.id;
    const id = this.nextId++;
    this._toasts.update((list) => [...list, { id, kind, message }]);
    if (ttlMs > 0) this.timers.set(id, setTimeout(() => this.dismiss(id), ttlMs));
    return id;
  }

  dismiss(id: number): void {
    const timer = this.timers.get(id);
    if (timer !== undefined) clearTimeout(timer);
    this.timers.delete(id);
    this._toasts.update((list) => list.filter((t) => t.id !== id));
  }
}
