import { TestBed } from '@angular/core/testing';
import { FeatureToggleService } from './feature-toggle.service';
import { ToastService } from './toast.service';

describe('FeatureToggleService', () => {
  let service: FeatureToggleService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [FeatureToggleService, ToastService]
    });
    service = TestBed.inject(FeatureToggleService);
  });

  it('should initialize all 7 enterprise roles and 21 feature flags', () => {
    expect(service.roles().length).toBe(7);
    expect(service.featureFlags().length).toBe(21);
    expect(service.activeRole()).toBe('hr_manager');
  });

  it('should enforce role-based access defaults across different roles', () => {
    service.activeRole.set('operator');
    expect(service.hasFeature('module.profile')).toBeTrue();
    expect(service.hasFeature('action.biometric_punch')).toBeTrue();
    expect(service.hasFeature('module.settings')).toBeFalse();
    expect(service.hasFeature('action.payroll_process')).toBeFalse();

    service.activeRole.set('payroll_officer');
    expect(service.hasFeature('module.payroll')).toBeTrue();
    expect(service.hasFeature('action.payroll_process')).toBeTrue();
    expect(service.hasFeature('action.view_all_bank_details')).toBeTrue();
    expect(service.hasFeature('action.leave_approve_reject')).toBeFalse();
  });

  it('should disable access across all roles when a global feature flag is turned off', async () => {
    service.activeRole.set('payroll_officer');
    expect(service.hasFeature('module.payroll')).toBeTrue();

    const ok = await service.toggleGlobalFeature('module.payroll', false);
    expect(ok).toBeTrue();
    expect(service.hasFeature('module.payroll')).toBeFalse();

    service.activeRole.set('super_admin');
    expect(service.hasFeature('module.payroll')).toBeFalse();
  });

  it('should prevent disabling protected core safety features globally', async () => {
    const ok = await service.toggleGlobalFeature('module.settings', false);
    expect(ok).toBeFalse();
    expect(service.isGloballyEnabled('module.settings')).toBeTrue();
  });

  it('should prevent super_admin from disabling its own governance controls', async () => {
    const ok = await service.toggleRoleFeature('super_admin', 'action.manage_feature_toggles', false);
    expect(ok).toBeFalse();
    expect(service.isRoleEnabled('super_admin', 'action.manage_feature_toggles')).toBeTrue();
  });

  it('should update effective features and record audit trail when toggling role feature', async () => {
    const initialCount = service.auditLogs().length;
    service.activeRole.set('operator');
    expect(service.hasFeature('module.dashboard')).toBeFalse();

    const changed = await service.toggleRoleFeature('operator', 'module.dashboard', true);
    expect(changed).toBeTrue();
    expect(service.hasFeature('module.dashboard')).toBeTrue();
    expect(service.auditLogs().length).toBe(initialCount + 1);
    expect(service.auditLogs()[0].action).toBe('ROLE_FEATURE_ENABLED');
  });

  it('should apply presets and reset cleanly to defaults', async () => {
    await service.applyPreset('self_service_plus');
    service.activeRole.set('operator');
    expect(service.hasFeature('module.dashboard')).toBeTrue();

    await service.resetToDefaults();
    expect(service.hasFeature('module.dashboard')).toBeFalse();
  });
});
