import { inject } from '@angular/core';
import { CanActivateFn, Router } from '@angular/router';
import { FeatureKey } from '../models/workforce.model';
import { FeatureToggleService } from '../services/feature-toggle.service';
import { ToastService } from '../services/toast.service';

export function featureGuard(requiredFeature: FeatureKey): CanActivateFn {
  return () => {
    const featureToggle = inject(FeatureToggleService);
    const router = inject(Router);
    const toast = inject(ToastService);

    if (featureToggle.hasFeature(requiredFeature)) {
      return true;
    }

    const roleName = featureToggle.activeRoleDefinition().displayName;
    toast.warning(
      'Feature Disabled for Role',
      `"${requiredFeature}" is currently turned off for [${roleName}].`
    );

    const fallback = featureToggle.getFallbackRouteForActiveRole();
    return router.parseUrl(fallback);
  };
}
