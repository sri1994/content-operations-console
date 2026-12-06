import { ComponentFixture, TestBed } from '@angular/core/testing';
import { HomeBuilder } from './home-builder';

describe('HomeBuilder', () => {
  let fixture: ComponentFixture<HomeBuilder>;

  beforeEach(async () => {
    await TestBed.configureTestingModule({
      imports: [HomeBuilder],
    }).compileComponents();

    fixture = TestBed.createComponent(HomeBuilder);
    await fixture.whenStable();
  });

  it('should create', () => {
    expect(fixture.componentInstance).toBeTruthy();
  });

  it('renders its heading', () => {
    const h1 = (fixture.nativeElement as HTMLElement).querySelector('h1');
    expect(h1?.textContent).toBe('Home Builder');
  });
});
