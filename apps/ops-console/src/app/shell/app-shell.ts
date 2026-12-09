import {
  ChangeDetectionStrategy,
  Component,
  computed,
  effect,
  inject,
  signal,
} from '@angular/core';
import { DOCUMENT } from '@angular/common';
import { Router, RouterOutlet } from '@angular/router';
import { AI_DEFAULT_MODELS, AiConfigStore, CatalogueRepositoryService, CurrentUserStore, ToastStore } from '@ops/shared/data-access';
import { AiProviderConfig, PaletteResult, searchCommands } from '@ops/shared/domain';
import {
  PaletteQuickAction,
  Theme,
  UiAiSettingsModalComponent,
  UiCommandPaletteModalComponent,
  UiToastHostComponent,
  toggleTheme,
} from '@ops/shared/ui';
import { ShellHeader } from './shell-header';
import { ShellNav } from './shell-nav';

@Component({
  selector: 'ops-app-shell',
  imports: [RouterOutlet, ShellHeader, ShellNav, UiAiSettingsModalComponent, UiToastHostComponent, UiCommandPaletteModalComponent],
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
        (searchOpen)="toggleSearch()"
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
    <ops-command-palette-modal
      [open]="searchOpen()"
      [query]="query()"
      [results]="results()"
      [activeIndex]="activeIndex()"
      (queryChange)="onQuery($event)"
      (activeIndexChange)="activeIndex.set($event)"
      (selectResult)="select($event)"
      (quickAction)="quick($event)"
      (closed)="closeSearch()"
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
  private readonly router = inject(Router);
  private readonly repo = inject(CatalogueRepositoryService);

  readonly navCollapsed = signal(false);
  readonly theme = signal<Theme>('dark');
  protected readonly aiSettingsOpen = signal(false);
  protected readonly toggle = toggleTheme;

  protected readonly searchOpen = signal(false);
  protected readonly query = signal('');
  protected readonly activeIndex = signal(0);
  protected readonly results = computed(() => searchCommands(this.repo.mediaItems(), this.query()));

  protected toggleSearch(): void {
    if (this.searchOpen()) {
      this.closeSearch();
    } else {
      this.query.set('');
      this.activeIndex.set(0);
      this.searchOpen.set(true);
    }
  }

  protected closeSearch(): void {
    this.searchOpen.set(false);
  }

  protected onQuery(value: string): void {
    this.query.set(value);
    this.activeIndex.set(0);
  }

  protected select(result: PaletteResult): void {
    this.closeSearch();
    if (result.kind === 'command') void this.router.navigateByUrl(result.path);
    else void this.router.navigate(['/catalogue'], { queryParams: { item: result.item.id } });
  }

  protected quick({ result, target }: PaletteQuickAction): void {
    this.closeSearch();
    void this.router.navigate(['/ai-studio'], { queryParams: { item: result.item.id, drawer: target } });
  }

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
