import { Route } from '@angular/router';

export const appRoutes: Route[] = [
  { path: '', pathMatch: 'full', redirectTo: 'catalogue' },
  {
    path: 'catalogue',
    title: 'Catalogue',
    loadComponent: () =>
      import('@ops/feature/catalogue').then((m) => m.CatalogueListPage),
  },
  {
    path: 'workflow',
    title: 'Workflow',
    loadComponent: () =>
      import('@ops/feature/workflow').then((m) => m.WorkflowQueuePage),
  },
  {
    path: 'ai-studio',
    title: 'AI Studio',
    loadComponent: () =>
      import('@ops/feature/ai-studio').then((m) => m.AiStudio),
  },
  {
    path: 'home-builder',
    title: 'Home Builder',
    loadComponent: () =>
      import('@ops/feature/home-builder').then((m) => m.HomeBuilder),
  },
  { path: '**', redirectTo: 'catalogue' },
];
