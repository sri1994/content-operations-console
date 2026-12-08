import {
  ChangeDetectionStrategy,
  Component,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { RouterOutlet } from '@angular/router';
import { AI_DEFAULT_MODELS, AiConfigStore, CurrentUserStore, ToastStore } from '@ops/shared/data-access';
import { AiProviderConfig } from '@ops/shared/domain';
import { Theme, UiAiSettingsModalComponent, UiToastHostComponent, toggleTheme } from '@ops/shared/ui';
import { ShellHeader } from './shell-header';
import { ShellNav } from './shell-nav';

@Component({
  selector: 'ops-app-shell',
  imports: [RouterOutlet, ShellHeader, ShellNav, UiAiSettingsModalComponent, UiToastHostComponent],
  template: `
    <div class="shell" [class.nav-collapsed]="navCollapsed()">
      <ops-shell-header
        class="header"
        [role]="user.role()"
        [theme]="theme()"
        [aiMode]="ai.effectiveMode()"
        (roleChange)="user.setRole($event)"
        (themeToggle)="theme.set(toggle(theme()))"
        (navToggle)="navCollapsed.set(!navCollapsed())"
        (aiSettingsRequested)="aiSettingsOpen.set(true)"
      />
      <ops-shell-nav class="nav" [collapsed]="navCollapsed()" />
      <main class="content"><router-outlet /></main>
    </div>
    <ops-ai-settings-modal
      [open]="aiSettingsOpen()"
      [mode]="ai.mode()"
      [provider]="ai.provider()"
      [model]="ai.model()"
      [hasKey]="ai.hasKey()"
      [maskedKey]="ai.maskedKey()"
      [defaultModels]="defaultModels"
      (saved)="saveAi($event)"
      (keyCleared)="clearAiKey()"
      (modeChange)="ai.setMode($event)"
      (closed)="aiSettingsOpen.set(false)"
    />
    <ops-toast-host [toasts]="toasts.toasts()" (dismissed)="toasts.dismiss($event)" />
  `,
  styleUrl: './app-shell.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class AppShell {
  protected readonly user = inject(CurrentUserStore);
  protected readonly ai = inject(AiConfigStore);
  protected readonly toasts = inject(ToastStore);
  protected readonly defaultModels = AI_DEFAULT_MODELS;
  private readonly document = inject(DOCUMENT);

  readonly navCollapsed = signal(false);
  readonly theme = signal<Theme>('dark');
  protected readonly aiSettingsOpen = signal(false);
  protected readonly toggle = toggleTheme;

  protected saveAi(config: AiProviderConfig): void {
    this.ai.save(config);
    this.aiSettingsOpen.set(false);
    this.toasts.show(this.ai.effectiveMode() === 'byok' ? 'AI settings saved. Live BYOK is active.' : 'AI settings saved.');
  }

  protected clearAiKey(): void {
    this.ai.clearKey();
    this.toasts.show('API key cleared. Using the local mock.');
  }

  constructor() {
    effect(() => {
      this.document.documentElement.dataset['theme'] = this.theme();
    });
  }
}
