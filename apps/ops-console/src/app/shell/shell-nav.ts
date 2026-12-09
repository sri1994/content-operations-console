import { ChangeDetectionStrategy, Component, input } from '@angular/core';
import { RouterLink, RouterLinkActive } from '@angular/router';

export interface NavItem {
  label: string;
  path: string;
}

export const NAV_ITEMS: readonly NavItem[] = [
  { label: 'Dashboard', path: '/' },
  { label: 'Catalogue', path: '/catalogue' },
  { label: 'Workflow', path: '/workflow' },
  { label: 'AI Studio', path: '/ai-studio' },
  { label: 'Home Builder', path: '/home-builder' },
];

@Component({
  selector: 'ops-shell-nav',
  imports: [RouterLink, RouterLinkActive],
  template: `
    <nav aria-label="Main" [class.collapsed]="collapsed()">
      <ul>
        @for (item of items; track item.path) {
          <li>
            <a
              [routerLink]="item.path"
              routerLinkActive="active"
              [routerLinkActiveOptions]="{ exact: item.path === '/' }"
              [attr.title]="collapsed() ? item.label : null"
              [attr.aria-label]="item.label"
            >
              <span class="glyph" aria-hidden="true">{{
                item.label.charAt(0)
              }}</span>
              <span class="label">{{ item.label }}</span>
            </a>
          </li>
        }
      </ul>
    </nav>
  `,
  styleUrl: './shell-nav.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class ShellNav {
  readonly collapsed = input(false);
  protected readonly items = NAV_ITEMS;
}
