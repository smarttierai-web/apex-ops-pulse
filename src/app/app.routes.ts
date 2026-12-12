import { Routes } from '@angular/router';
import { featureGuard } from './core/guards/feature.guard';

export const routes: Routes = [
  {
    path: '',
    redirectTo: 'dashboard',
    pathMatch: 'full'
  },
  {
    path: 'dashboard',
    canActivate: [featureGuard('module.dashboard')],
    loadComponent: () => import('./features/dashboard/dashboard.component').then(m => m.DashboardComponent),
    title: 'Dashboard | Apex OpsPulse'
  },
  {
    path: 'directory',
    canActivate: [featureGuard('module.directory')],
    loadComponent: () => import('./features/directory/directory.component').then(m => m.DirectoryComponent),
    title: 'Workforce Directory | Apex OpsPulse'
  },
  {
    path: 'profile',
    canActivate: [featureGuard('module.profile')],
    loadComponent: () => import('./features/profile/profile.component').then(m => m.ProfileComponent),
    title: 'Individual Employee Details | Apex OpsPulse'
  },
  {
    path: 'employee-details',
    redirectTo: 'profile',
    pathMatch: 'full'
  },
  {
    path: 'attendance',
    canActivate: [featureGuard('module.attendance')],
    loadComponent: () => import('./features/attendance/attendance.component').then(m => m.AttendanceComponent),
    title: 'Daily Attendance | Apex OpsPulse'
  },
  {
    path: 'biometric',
    canActivate: [featureGuard('module.biometric')],
    loadComponent: () => import('./features/biometric/biometric-terminal.component').then(m => m.BiometricTerminalComponent),
    title: 'Biometric Gate Terminal | Apex OpsPulse'
  },
  {
    path: 'leaves',
    canActivate: [featureGuard('module.leaves')],
    loadComponent: () => import('./features/leaves/leaves.component').then(m => m.LeavesComponent),
    title: 'Leave Approvals | Apex OpsPulse'
  },
  {
    path: 'payroll',
    canActivate: [featureGuard('module.payroll')],
    loadComponent: () => import('./features/payroll/payroll.component').then(m => m.PayrollComponent),
    title: 'Payroll & Compensation | Apex OpsPulse'
  },
  {
    path: 'performance',
    canActivate: [featureGuard('module.performance')],
    loadComponent: () => import('./features/performance/performance.component').then(m => m.PerformanceComponent),
    title: 'Performance & Reviews | Apex OpsPulse'
  },
  {
    path: 'policies',
    canActivate: [featureGuard('module.policies')],
    loadComponent: () => import('./features/policies/policies.component').then(m => m.PoliciesComponent),
    title: 'Compliance & SOPs | Apex OpsPulse'
  },
  {
    path: 'settings',
    canActivate: [featureGuard('module.settings')],
    loadComponent: () => import('./features/settings/settings.component').then(m => m.SettingsComponent),
    title: 'Admin Control Center | Apex OpsPulse'
  },
  {
    path: '**',
    redirectTo: 'dashboard'
  }
];
