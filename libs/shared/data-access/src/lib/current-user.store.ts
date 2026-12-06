import { Injectable, signal } from '@angular/core';
import { USER_ROLES, UserRole } from '@ops/shared/domain';

@Injectable({ providedIn: 'root' })
export class CurrentUserStore {
  private readonly _role = signal<UserRole>('EDITOR');

  readonly role = this._role.asReadonly();

  setRole(role: UserRole): void {
    if (USER_ROLES.includes(role)) {
      this._role.set(role);
    }
  }
}
