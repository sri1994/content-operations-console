import { ComponentFixture, TestBed } from '@angular/core/testing';
import { Workflow } from './workflow';

describe('Workflow', () => {
  let fixture: ComponentFixture<Workflow>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [Workflow],
    }).compileComponents();

    fixture = TestBed.createComponent(Workflow);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders its heading', () => {
    const h1 = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(h1?.textContent).toBe('Workflow');
  });
});
