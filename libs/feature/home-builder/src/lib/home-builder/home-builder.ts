import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'ops-home-builder',
  imports: [],
  templateUrl: './home-builder.html',
  styleUrl: './home-builder.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HomeBuilder {}
