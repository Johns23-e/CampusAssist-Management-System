import { Routes } from '@angular/router';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'login',
    pathMatch: 'full',
  },
  {
    path: 'login',
    loadComponent: () => import('./login.component').then((m) => m.LoginComponent),
  },
  {
    path: 'student/dashboard',
    loadComponent: () =>
      import('./student-dashboard.component').then((m) => m.StudentDashboardComponent),
  },
  {
    path: 'admin/dashboard',
    loadComponent: () =>
      import('./admin-dashboard.component').then((m) => m.AdminDashboardComponent),
  },
  {
    path: '**',
    redirectTo: 'login',
  },
];
