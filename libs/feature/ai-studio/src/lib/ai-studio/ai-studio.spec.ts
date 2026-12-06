import { ComponentFixture, TestBed } from '@angular/core/testing';
import { AiStudio } from './ai-studio';

describe('AiStudio', () => {
  let fixture: ComponentFixture<AiStudio>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [AiStudio],
    }).compileComponents();

    fixture = TestBed.createComponent(AiStudio);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders its heading', () => {
    const h1 = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(h1?.textContent).toBe('AI Studio');
  });
});
