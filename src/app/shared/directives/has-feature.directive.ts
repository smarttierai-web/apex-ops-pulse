import {
  Directive,
  TemplateRef,
  ViewContainerRef,
  effect,
  inject,
  input
} from '@angular/core';
import { FeatureKey } from '../../core/models/workforce.model';
import { FeatureToggleService } from '../../core/services/feature-toggle.service';

@Directive({
  selector: '[appHasFeature]',
  standalone: true
})
export class HasFeatureDirective {
  private templateRef = inject(TemplateRef<unknown>);
  private viewContainer = inject(ViewContainerRef);
  private featureToggle = inject(FeatureToggleService);

  appHasFeature = input.required<FeatureKey | FeatureKey[]>();
  private hasView = false;

  constructor() {
    effect(() => {
      const requirement = this.appHasFeature();
      const allowed = Array.isArray(requirement)
        ? this.featureToggle.hasAnyFeature(requirement)
        : this.featureToggle.hasFeature(requirement);

      if (allowed && !this.hasView) {
        this.viewContainer.createEmbeddedView(this.templateRef);
        this.hasView = true;
      } else if (!allowed && this.hasView) {
        this.viewContainer.clear();
        this.hasView = false;
      }
    });
  }
}
