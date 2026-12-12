import { TestBed } from '@angular/core/testing';
import { SupabaseService } from './supabase.service';
import { FeatureToggleService } from './feature-toggle.service';
import { ToastService } from './toast.service';

describe('SupabaseService Biometric Machine & Daily Activity', () => {
  let service: SupabaseService;

  beforeEach(() => {
    localStorage.clear();
    TestBed.configureTestingModule({
      providers: [SupabaseService, FeatureToggleService, ToastService]
    });
    service = TestBed.inject(SupabaseService);
  });

  it('should register a new biometric hardware machine', async () => {
    const initialCount = service.biometricDevices().length;
    const dev = await service.registerBiometricDevice({
      device_code: 'BIO-TEST-01',
      name: 'ZKTeco Test Gate',
      vendor: 'zkteco',
      ip_address: '192.168.10.99',
      port: 4370,
      protocol: 'adms_http_push',
      location_gate: 'Test Gate 99'
    });

    expect(service.biometricDevices().length).toBe(initialCount + 1);
    expect(dev.device_code).toBe('BIO-TEST-01');
    expect(dev.status).toBe('online');
  });

  it('should enroll an employee on a biometric machine and punch via PIN', async () => {
    const dev = service.biometricDevices()[0];
    const targetUserId = '00000000-0000-0000-0000-000000000004'; // Niexa Snana (AOP-1035)

    const enrollment = await service.registerBiometricEnrollment({
      userId: targetUserId,
      deviceId: dev.id,
      deviceUserPin: '9035',
      biometricType: 'fingerprint',
      fingerIndex: 1
    });

    expect(enrollment.device_user_pin).toBe('9035');
    expect(enrollment.status).toBe('active');

    const log = await service.simulateHardwareMachinePunch(dev.id, '9035', 'check_in');
    expect(log).not.toBeNull();
    expect(log?.user_id).toBe(targetUserId);
    expect(log?.method).toBe('biometric');
    expect(log?.device_code).toBe(dev.device_code);
  });

  it('should calculate daily start-of-day, end-of-day, and duration accurately', async () => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const summaries = service.getDailyActivityForDate(todayIso);

    expect(summaries.length).toBe(service.workforce().length);

    // Admin Smith (AOP-1042) has seeded check-in at 08:48 and check-out at 17:30 today
    const adminSmith = summaries.find(s => s.employee.employee_id === 'AOP-1042');
    expect(adminSmith).toBeDefined();
    expect(adminSmith?.day_status).toBe('completed_day');
    expect(adminSmith?.day_start_at).not.toBeNull();
    expect(adminSmith?.day_end_at).not.toBeNull();
    expect(adminSmith?.worked_minutes).toBeGreaterThan(400);

    // Annen Smith (AOP-1028) started at 06:02, took break at 12:00, returned 12:32 -> on_floor
    const annen = summaries.find(s => s.employee.employee_id === 'AOP-1028');
    expect(annen?.day_status).toBe('on_floor');
    expect(annen?.break_count).toBe(1);
    expect(annen?.punches.length).toBe(3);
  });
});
