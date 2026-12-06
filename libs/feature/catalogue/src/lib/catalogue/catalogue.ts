import { ChangeDetectionStrategy, Component } from '@angular/core';

@Component({
  selector: 'ops-catalogue',
  imports: [],
  templateUrl: './catalogue.html',
  styleUrl: './catalogue.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class Catalogue {}
