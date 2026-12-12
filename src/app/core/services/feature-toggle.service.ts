import { Injectable, computed, inject, signal } from '@angular/core';
import { RealtimeChannel, SupabaseClient } from '@supabase/supabase-js';
import {
  AuditLogEntry,
  FeatureFlagDefinition,
  FeatureKey,
  RoleDefinition,
  RoleFeatureMatrix,
  UserProfile,
  UserRole
} from '../models/workforce.model';
import {
  cloneDefaultFlags,
  cloneDefaultMatrix,
  ENTERPRISE_ROLES
} from '../config/rbac-defaults';
import { ToastService } from './toast.service';

const STORAGE_FLAGS_KEY = 'apex_feature_flags_v2';
const STORAGE_MATRIX_KEY = 'apex_role_matrix_v2';
const STORAGE_AUDIT_KEY = 'apex_audit_logs_v2';

@Injectable({
  providedIn: 'root'
})
export class FeatureToggleService {
  private toast = inject(ToastService);
  private supabaseClient: SupabaseClient | null = null;
  private realtimeChannel: RealtimeChannel | null = null;

  readonly roles = signal<RoleDefinition[]>(ENTERPRISE_ROLES);
  readonly featureFlags = signal<FeatureFlagDefinition[]>(this.loadInitialFlags());
  readonly roleMatrix = signal<RoleFeatureMatrix>(this.loadInitialMatrix());
  readonly activeRole = signal<UserRole>('hr_manager');
  readonly activeActor = signal<{ id: string; name: string }>({
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Admin User'
  });
  readonly auditLogs = signal<AuditLogEntry[]>(this.loadInitialAuditLogs());
  readonly isRemoteSynced = signal<boolean>(false);

  readonly activeRoleDefinition = computed<RoleDefinition>(() => {
    const slug = this.activeRole();
    return this.roles().find(r => r.slug === slug) || this.roles()[this.roles().length - 1];
  });

  readonly effectiveFeatures = computed<Record<FeatureKey, boolean>>(() => {
    const role = this.activeRole();
    const flags = this.featureFlags();
    const matrix = this.roleMatrix();
    const rolePerms = matrix[role] || ({} as Record<FeatureKey, boolean>);

    const resolved = {} as Record<FeatureKey, boolean>;
    for (const flag of flags) {
      resolved[flag.key] = Boolean(flag.isGloballyEnabled && rolePerms[flag.key]);
    }
    return resolved;
  });

  readonly enabledCountForActiveRole = computed<number>(() => {
    const resolved = this.effectiveFeatures();
    return Object.values(resolved).filter(Boolean).length;
  });

  hasFeature(key: FeatureKey): boolean {
    return Boolean(this.effectiveFeatures()[key]);
  }

  hasAnyFeature(keys: FeatureKey[]): boolean {
    const resolved = this.effectiveFeatures();
    return keys.some(k => Boolean(resolved[k]));
  }

  isGloballyEnabled(key: FeatureKey): boolean {
    return Boolean(this.featureFlags().find(f => f.key === key)?.isGloballyEnabled);
  }

  isRoleEnabled(role: UserRole, key: FeatureKey): boolean {
    return Boolean(this.roleMatrix()[role]?.[key]);
  }

  isEffectiveForRole(role: UserRole, key: FeatureKey): boolean {
    return this.isGloballyEnabled(key) && this.isRoleEnabled(role, key);
  }

  getEnabledCount(role: UserRole): number {
    const flags = this.featureFlags();
    const perms = this.roleMatrix()[role];
    if (!perms) return 0;
    return flags.filter(f => f.isGloballyEnabled && perms[f.key]).length;
  }

  getRoleDefinition(role: UserRole): RoleDefinition {
    return this.roles().find(r => r.slug === role) || this.roles()[this.roles().length - 1];
  }

  getFallbackRouteForActiveRole(): string {
    const priorityOrder: { key: FeatureKey; route: string }[] = [
      { key: 'module.dashboard', route: '/dashboard' },
      { key: 'module.profile', route: '/profile' },
      { key: 'module.attendance', route: '/attendance' },
      { key: 'module.biometric', route: '/biometric' },
      { key: 'module.policies', route: '/policies' },
      { key: 'module.leaves', route: '/leaves' },
      { key: 'module.payroll', route: '/payroll' }
    ];

    const preferred = this.activeRoleDefinition().defaultLandingRoute;
    const preferredMatch = priorityOrder.find(p => p.route === preferred && this.hasFeature(p.key));
    if (preferredMatch) return preferredMatch.route;

    const firstAllowed = priorityOrder.find(p => this.hasFeature(p.key));
    return firstAllowed ? firstAllowed.route : '/profile';
  }

  syncUserContext(user: UserProfile | null): void {
    if (!user) return;
    this.activeRole.set(user.role);
    this.activeActor.set({
      id: user.id,
      name: `${user.first_name} ${user.last_name}`.trim()
    });
  }

  async connectSupabase(client: SupabaseClient): Promise<void> {
    this.supabaseClient = client;

    try {
      const [flagsRes, permsRes, auditRes] = await Promise.all([
        client.from('feature_flags').select('*'),
        client.from('role_feature_permissions').select('*'),
        client.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(40)
      ]);

      if (!flagsRes.error && flagsRes.data && flagsRes.data.length > 0) {
        const mergedFlags = cloneDefaultFlags().map(def => {
          const remote = flagsRes.data.find((r: any) => r.key === def.key);
          return remote
            ? {
                ...def,
                isGloballyEnabled: Boolean(remote.is_globally_enabled),
                updatedAt: remote.updated_at
              }
            : def;
        });
        this.featureFlags.set(mergedFlags);
        this.persistFlags(mergedFlags);
      }

      if (!permsRes.error && permsRes.data && permsRes.data.length > 0) {
        const matrix = cloneDefaultMatrix();
        for (const row of permsRes.data as any[]) {
          const role = row.role_slug as UserRole;
          const key = row.feature_key as FeatureKey;
          if (matrix[role] && key in matrix[role]) {
            matrix[role][key] = Boolean(row.is_enabled);
          }
        }
        this.roleMatrix.set(matrix);
        this.persistMatrix(matrix);
      }

      if (!auditRes.error && auditRes.data && auditRes.data.length > 0) {
        this.auditLogs.set(auditRes.data as AuditLogEntry[]);
      }

      this.isRemoteSynced.set(true);
      this.subscribeToToggleChanges(client);
    } catch (err) {
      console.warn('FeatureToggleService remote sync skipped, using local store:', err);
      this.isRemoteSynced.set(false);
    }
  }

  private subscribeToToggleChanges(client: SupabaseClient): void {
    if (this.realtimeChannel) {
      client.removeChannel(this.realtimeChannel);
    }

    this.realtimeChannel = client
      .channel('apex-rbac-feature-toggles')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'feature_flags' },
        (payload: any) => {
          const row = payload.new;
          if (!row?.key) return;
          this.featureFlags.update(list =>
            list.map(f =>
              f.key === row.key ? { ...f, isGloballyEnabled: Boolean(row.is_globally_enabled), updatedAt: row.updated_at } : f
            )
          );
        }
      )
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'role_feature_permissions' },
        (payload: any) => {
          const row = payload.new;
          if (!row?.role_slug || !row?.feature_key) return;
          const role = row.role_slug as UserRole;
          const key = row.feature_key as FeatureKey;
          this.roleMatrix.update(prev => {
            if (!prev[role]) return prev;
            return {
              ...prev,
              [role]: {
                ...prev[role],
                [key]: Boolean(row.is_enabled)
              }
            };
          });
        }
      )
      .subscribe();
  }

  async toggleGlobalFeature(key: FeatureKey, enabled: boolean): Promise<boolean> {
    const flag = this.featureFlags().find(f => f.key === key);
    if (!flag) return false;

    if (flag.isCoreSafety && !enabled) {
      this.toast.warning(
        'Protected Core Feature',
        `"${flag.name}" is marked as a core safety/admin control and cannot be globally disabled.`
      );
      return false;
    }

    const updated = this.featureFlags().map(f =>
      f.key === key ? { ...f, isGloballyEnabled: enabled, updatedAt: new Date().toISOString() } : f
    );
    this.featureFlags.set(updated);
    this.persistFlags(updated);

    await this.recordAudit({
      action: enabled ? 'GLOBAL_FLAG_ENABLED' : 'GLOBAL_FLAG_DISABLED',
      target_type: 'feature_flag',
      target_id: key,
      details: `${enabled ? 'Enabled' : 'Disabled'} global feature toggle "${flag.name}" (${key})`
    });

    this.toast.info(
      `Global Toggle ${enabled ? 'Enabled' : 'Disabled'}`,
      `${flag.name} is now ${enabled ? 'active' : 'off'} across all roles.`
    );

    if (this.isRemoteSynced() && this.supabaseClient) {
      try {
        await this.supabaseClient.rpc('toggle_global_feature', {
          p_feature_key: key,
          p_enabled: enabled
        });
      } catch (err) {
        console.warn('Remote toggle_global_feature RPC warning:', err);
      }
    }

    return true;
  }

  async toggleRoleFeature(role: UserRole, key: FeatureKey, enabled: boolean): Promise<boolean> {
    if (role === 'super_admin' && !enabled && (key === 'module.settings' || key === 'action.manage_feature_toggles')) {
      this.toast.warning(
        'Lockout Prevention',
        'Super Admin must retain access to the Control Center and Feature Toggles.'
      );
      return false;
    }

    const updated: RoleFeatureMatrix = {
      ...this.roleMatrix(),
      [role]: {
        ...this.roleMatrix()[role],
        [key]: enabled
      }
    };
    this.roleMatrix.set(updated);
    this.persistMatrix(updated);

    const roleLabel = this.getRoleDefinition(role).displayName;
    const flagLabel = this.featureFlags().find(f => f.key === key)?.name || key;

    await this.recordAudit({
      action: enabled ? 'ROLE_FEATURE_ENABLED' : 'ROLE_FEATURE_DISABLED',
      target_type: 'role_permission',
      target_id: `${role}:${key}`,
      details: `${enabled ? 'Granted' : 'Revoked'} "${flagLabel}" for role [${roleLabel}]`
    });

    if (this.isRemoteSynced() && this.supabaseClient) {
      try {
        await this.supabaseClient.rpc('toggle_role_feature', {
          p_role: role,
          p_feature_key: key,
          p_enabled: enabled
        });
      } catch (err) {
        console.warn('Remote toggle_role_feature RPC warning:', err);
      }
    }

    return true;
  }

  async applyPreset(preset: 'enterprise_default' | 'strict_lockdown' | 'self_service_plus'): Promise<void> {
    if (preset === 'enterprise_default') {
      await this.resetToDefaults();
      return;
    }

    const matrix = cloneDefaultMatrix();
    const flags = cloneDefaultFlags();

    if (preset === 'strict_lockdown') {
      // Lock down financial unmasking & supervisor overrides except top governance/finance
      matrix.supervisor['action.performance_conduct'] = true;
      matrix.supervisor['action.broadcast_announcement'] = false;
      matrix.hr_manager['action.payroll_process'] = false;
      matrix.operator['module.payroll'] = false;
      matrix.operator['module.performance'] = false;
      this.toast.warning('Strict Lockdown Applied', 'Operator & cross-department operational toggles tightened.');
    } else if (preset === 'self_service_plus') {
      // Enable dashboard & directory visibility for operators and safety officers
      matrix.operator['module.dashboard'] = true;
      matrix.operator['module.directory'] = true;
      matrix.safety_officer['module.leaves'] = true;
      matrix.safety_officer['module.performance'] = true;
      this.toast.success('Self-Service Plus Applied', 'Dashboard and directory toggles enabled for floor operators.');
    }

    this.featureFlags.set(flags);
    this.roleMatrix.set(matrix);
    this.persistFlags(flags);
    this.persistMatrix(matrix);

    await this.recordAudit({
      action: 'RBAC_PRESET_APPLIED',
      target_type: 'system',
      target_id: preset,
      details: `Applied governance toggle preset [${preset}]`
    });
  }

  async resetToDefaults(): Promise<void> {
    const flags = cloneDefaultFlags();
    const matrix = cloneDefaultMatrix();
    this.featureFlags.set(flags);
    this.roleMatrix.set(matrix);
    this.persistFlags(flags);
    this.persistMatrix(matrix);

    await this.recordAudit({
      action: 'RBAC_RESET_DEFAULTS',
      target_type: 'system',
      target_id: 'rbac_matrix',
      details: 'Reset all global feature flags and role permission toggles to enterprise defaults'
    });

    this.toast.success('Enterprise Defaults Restored', 'All 7 roles and 21 feature toggles reset to baseline.');
  }

  async recordAudit(params: Omit<AuditLogEntry, 'id' | 'actor_id' | 'actor_name' | 'actor_role' | 'created_at'>): Promise<void> {
    const actor = this.activeActor();
    const role = this.activeRole();

    const entry: AuditLogEntry = {
      id: `aud-${Date.now()}-${Math.floor(Math.random() * 1000)}`,
      actor_id: actor.id,
      actor_name: actor.name,
      actor_role: role,
      action: params.action,
      target_type: params.target_type,
      target_id: params.target_id,
      details: params.details,
      created_at: new Date().toISOString()
    };

    this.auditLogs.update(list => {
      const next = [entry, ...list].slice(0, 60);
      this.persistAuditLogs(next);
      return next;
    });

    if (this.isRemoteSynced() && this.supabaseClient) {
      try {
        await this.supabaseClient.from('audit_logs').insert({
          actor_id: entry.actor_id,
          actor_name: entry.actor_name,
          actor_role: entry.actor_role,
          action: entry.action,
          target_type: entry.target_type,
          target_id: entry.target_id,
          details: entry.details
        });
      } catch (err) {
        console.warn('Remote audit insert skipped:', err);
      }
    }
  }

  private loadInitialFlags(): FeatureFlagDefinition[] {
    try {
      const raw = localStorage.getItem(STORAGE_FLAGS_KEY);
      if (!raw) return cloneDefaultFlags();
      const parsed = JSON.parse(raw) as FeatureFlagDefinition[];
      return cloneDefaultFlags().map(def => {
        const saved = parsed.find(p => p.key === def.key);
        return saved ? { ...def, isGloballyEnabled: Boolean(saved.isGloballyEnabled), updatedAt: saved.updatedAt } : def;
      });
    } catch {
      return cloneDefaultFlags();
    }
  }

  private loadInitialMatrix(): RoleFeatureMatrix {
    try {
      const raw = localStorage.getItem(STORAGE_MATRIX_KEY);
      if (!raw) return cloneDefaultMatrix();
      const parsed = JSON.parse(raw) as Partial<RoleFeatureMatrix>;
      const matrix = cloneDefaultMatrix();
      for (const role of Object.keys(matrix) as UserRole[]) {
        if (parsed[role]) {
          matrix[role] = { ...matrix[role], ...parsed[role] };
        }
      }
      return matrix;
    } catch {
      return cloneDefaultMatrix();
    }
  }

  private loadInitialAuditLogs(): AuditLogEntry[] {
    try {
      const raw = localStorage.getItem(STORAGE_AUDIT_KEY);
      if (raw) return JSON.parse(raw) as AuditLogEntry[];
    } catch {
      // fall through to initial seed logs
    }
    return [
      {
        id: 'aud-seed-1',
        actor_id: '00000000-0000-0000-0000-000000000001',
        actor_name: 'Admin User',
        actor_role: 'super_admin',
        action: 'RBAC_MATRIX_INITIALIZED',
        target_type: 'system',
        target_id: 'rbac_v2',
        details: 'Initialized 7 enterprise roles and 21 feature toggles with RLS enforcement.',
        created_at: new Date(Date.now() - 3600000).toISOString()
      },
      {
        id: 'aud-seed-2',
        actor_id: '00000000-0000-0000-0000-000000000003',
        actor_name: 'Alexa Smom',
        actor_role: 'supervisor',
        action: 'ATTENDANCE_GATE_SYNC',
        target_type: 'attendance',
        target_id: 'gate-alpha',
        details: 'Verified biometric optical scanner health for Assembly & QC lines.',
        created_at: new Date(Date.now() - 1800000).toISOString()
      }
    ];
  }

  private persistFlags(flags: FeatureFlagDefinition[]): void {
    try {
      localStorage.setItem(STORAGE_FLAGS_KEY, JSON.stringify(flags));
    } catch {
      // ignore storage quota errors
    }
  }

  private persistMatrix(matrix: RoleFeatureMatrix): void {
    try {
      localStorage.setItem(STORAGE_MATRIX_KEY, JSON.stringify(matrix));
    } catch {
      // ignore storage quota errors
    }
  }

  private persistAuditLogs(logs: AuditLogEntry[]): void {
    try {
      localStorage.setItem(STORAGE_AUDIT_KEY, JSON.stringify(logs));
    } catch {
      // ignore storage quota errors
    }
  }
}
