import { Component, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router, RouterOutlet, RouterModule } from '@angular/router';
import { IconComponent } from './shared/components/icon.component';
import { ToastContainerComponent } from './shared/components/toast-container.component';
import { HasFeatureDirective } from './shared/directives/has-feature.directive';
import { SupabaseService } from './core/services/supabase.service';
import { FeatureToggleService } from './core/services/feature-toggle.service';
import { SettingsModalComponent } from './features/modals/settings-modal.component';
import { BiometricModalComponent } from './features/modals/biometric-modal.component';
import { UserRole } from './core/models/workforce.model';

@Component({
  selector: 'app-root',
  standalone: true,
  imports: [
    CommonModule,
    RouterOutlet,
    RouterModule,
    IconComponent,
    ToastContainerComponent,
    HasFeatureDirective,
    SettingsModalComponent,
    BiometricModalComponent
  ],
  templateUrl: './app.component.html',
  styleUrl: './app.component.css'
})
export class AppComponent {
  supabaseService = inject(SupabaseService);
  featureToggle = inject(FeatureToggleService);
  private router = inject(Router);

  currentUser = this.supabaseService.currentUser;
  metrics = this.supabaseService.metrics;
  activeRoleDef = this.featureToggle.activeRoleDefinition;
  allRoles = this.featureToggle.roles;

  showUserMenu = signal<boolean>(false);
  showSettingsModal = signal<boolean>(false);
  showBiometricModal = signal<boolean>(false);
  mobileSidebarOpen = signal<boolean>(false);

  toggleUserMenu() {
    this.showUserMenu.update(v => !v);
  }

  toggleMobileSidebar() {
    this.mobileSidebarOpen.update(v => !v);
  }

  closeMobileSidebar() {
    this.mobileSidebarOpen.set(false);
  }

  switchRoleAndRedirect(role: UserRole) {
    this.supabaseService.switchUserRole(role);
    this.showUserMenu.set(false);
    const targetRoute = this.featureToggle.getFallbackRouteForActiveRole();
    this.router.navigateByUrl(targetRoute);
  }
}
