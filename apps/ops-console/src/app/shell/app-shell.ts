import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { CurrentUserStore } from '@ops/shared/data-access';
import { Theme, toggleTheme } from '@ops/shared/ui';
import { ShellHeader } from './shell-header';
import { ShellNav } from './shell-nav';

@Component({
  selector: 'ops-app-shell',
  imports: [RouterOutlet, ShellHeader, ShellNav],
  template: `
    <div class="shell" [class.nav-collapsed]="navCollapsed()">
      <ops-shell-header
        class="header"
        [role]="user.role()"
        [theme]="theme()"
        (roleChange)="user.setRole($event)"
        (themeToggle)="theme.set(toggle(theme()))"
        (navToggle)="navCollapsed.set(!navCollapsed())"
      />
      <ops-shell-nav class="nav" [collapsed]="navCollapsed()" />
      <main class="content"><router-outlet /></main>
    </div>
  `,
  styleUrl: './app-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  protected readonly user = inject(CurrentUserStore);
  private readonly document = inject(DOCUMENT);

  readonly navCollapsed = signal(false);
  readonly theme = signal<Theme>('dark');
  protected readonly toggle = toggleTheme;

  constructor() {
    effect(() => {
      this.document.documentElement.dataset['theme'] = this.theme();
    });
  }
}
