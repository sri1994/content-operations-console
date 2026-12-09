import { TestBed } from '@angular/core/testing';
import { provideRouter } from '@angular/router';
import { App } from './app';
import { appRoutes } from './app.routes';

describe('App', () => {
  it('renders the app shell', async () => {
    await TestBed.configureTestingModule({
      imports: [App],
      providers: [provideRouter(appRoutes)],
    }).compileComponents();

    const fixture = TestBed.createComponent(App);
    await fixture.whenStable();

    expect(
      (fixture.nativeElement as HTMLElement).querySelector('ops-app-shell'),
    ).not.toBeNull();
  });

  it('redirects unknown paths to the dashboard', () => {
    const wildcard = appRoutes.find((r) => r.path === '**');
    expect(wildcard?.redirectTo).toBe('');
  });

  it('serves the dashboard on the landing route', () => {
    const landing = appRoutes.find((r) => r.path === '' && r.pathMatch === 'full');
    expect(landing?.title).toBe('Dashboard');
    expect(landing?.loadComponent).toBeDefined();
  });
});
