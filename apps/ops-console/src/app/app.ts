import { ChangeDetectionStrategy, Component } from '@angular/core';
import { AppShell } from './shell/app-shell';

@Component({
  imports: [AppShell],
  selector: 'ops-root',
  template: '<ops-app-shell />',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class App {}
