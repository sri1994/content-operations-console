import {
  ChangeDetectionStrategy,
  Component,
  input,
  output,
} from '@angular/core';
import { AiProviderMode, USER_ROLES, USER_ROLE_LABELS, UserRole } from '@ops/shared/domain';
import { Theme, UiAiModeBadgeComponent } from '@ops/shared/ui';

@Component({
  selector: 'ops-shell-header',
  imports: [UiAiModeBadgeComponent],
  template: `
    <header>
      <button
        type="button"
        class="icon"
        aria-label="Toggle navigation"
        (click)="navToggle.emit()"
      >
        &#9776;
      </button>
      <span class="brand">Content Ops</span>

      <button type="button" class="search" (click)="searchOpen.emit()">
        <span>Search content&hellip;</span>
        <kbd>{{ shortcutHint }}</kbd>
      </button>

      <ops-ai-mode-badge [mode]="aiMode()" (activated)="aiSettingsRequested.emit()" />

      <label class="role">
        <span class="visually-hidden">Active role</span>
        <select [value]="role()" (change)="onRoleChange($event)">
          @for (r of roles; track r) {
            <option [value]="r" [selected]="r === role()">
              {{ labels[r] }}
            </option>
          }
        </select>
      </label>

      <button
        type="button"
        class="icon"
        [attr.aria-label]="
          'Switch to ' + (theme() === 'dark' ? 'light' : 'dark') + ' theme'
        "
        (click)="themeToggle.emit()"
      >
        {{ theme() === 'dark' ? 'Light' : 'Dark' }}
      </button>
    </header>
  `,
  styleUrl: './shell-header.scss',
  host: { '(document:keydown)': 'onKeydown($event)' },
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellHeader {
  readonly role = input.required<UserRole>();
  readonly theme = input.required<Theme>();
  /** The AI mode that is actually running. */
  readonly aiMode = input<AiProviderMode>('mock');

  readonly roleChange = output<UserRole>();
  readonly themeToggle = output<void>();
  readonly navToggle = output<void>();
  readonly searchOpen = output<void>();
  readonly aiSettingsRequested = output<void>();

  /** `⌘K` on Apple platforms, `Ctrl K` elsewhere. */
  protected readonly shortcutHint = /Mac|iPhone|iPad/.test(globalThis.navigator?.platform ?? '') ? '⌘K' : 'Ctrl K';
  protected readonly roles = USER_ROLES;
  protected readonly labels = USER_ROLE_LABELS;

  protected onRoleChange(event: Event): void {
    const value = (event.target as HTMLSelectElement).value;
    const role = USER_ROLES.find((r) => r === value);
    if (role) {
      this.roleChange.emit(role);
    }
  }

  protected onKeydown(event: KeyboardEvent): void {
    if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
      event.preventDefault();
      this.searchOpen.emit();
    }
  }
}
