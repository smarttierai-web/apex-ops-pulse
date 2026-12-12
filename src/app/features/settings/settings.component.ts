import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Router } from '@angular/router';
import { IconComponent } from '../../shared/components/icon.component';
import { SupabaseService } from '../../core/services/supabase.service';
import { FeatureToggleService } from '../../core/services/feature-toggle.service';
import { FeatureCategory, FeatureFlagDefinition, FeatureKey, UserRole } from '../../core/models/workforce.model';
import { environment } from '../../../environments/environment';

type SettingsTab = 'matrix' | 'roles' | 'backend' | 'audit';

@Component({
  selector: 'app-settings',
  standalone: true,
  imports: [CommonModule, FormsModule, IconComponent],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-emerald-500 live-beacon"></span>
            <span class="text-xs uppercase font-mono tracking-wider text-teal-800 font-bold">
              RBAC Governance &amp; Feature Toggle Control Center
            </span>
          </div>
          <h1 class="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
            Multi-Role Access, Feature Flags &amp; Backend Controls
          </h1>
          <p class="text-xs text-slate-500 mt-0.5">
            Manage 7 enterprise roles, 21 granular feature toggles, Supabase PostgreSQL RLS, Edge Functions &amp; audit trails
          </p>
        </div>

        <!-- Active Role & Sync Badge -->
        <div class="flex flex-wrap items-center gap-2.5">
          <div class="px-3 py-1.5 rounded-xl bg-white border border-slate-200 text-xs flex items-center gap-2 shadow-2xs">
            <span class="text-slate-400">Previewing Role:</span>
            <span class="px-2 py-0.5 rounded-md font-bold text-[11px] border uppercase" [ngClass]="activeRoleDef().badgeClass">
              {{ activeRoleDef().displayName }}
            </span>
          </div>

          <div
            class="px-3 py-1.5 rounded-xl text-xs font-semibold border flex items-center gap-2"
            [ngClass]="supabaseService.isLiveConnected() ? 'bg-emerald-50 border-emerald-200 text-emerald-800' : 'bg-slate-100 border-slate-200 text-slate-700'"
          >
            <span class="w-2 h-2 rounded-full" [ngClass]="supabaseService.isLiveConnected() ? 'bg-emerald-500' : 'bg-teal-600'"></span>
            <span>{{ supabaseService.isLiveConnected() ? 'Supabase Cloud Synced' : 'Local Reactive Store' }}</span>
          </div>
        </div>
      </div>

      <!-- Summary KPI Strip -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-[#1B2C4E] text-white rounded-2xl p-4 shadow-card border border-[#263C66]">
          <div class="text-[11px] uppercase tracking-wider text-slate-300 font-semibold">Enterprise Roles</div>
          <div class="text-2xl font-bold mt-1">{{ roles().length }} Roles</div>
          <div class="text-[11px] text-teal-300 mt-1">Hierarchy L20 → L100</div>
        </div>

        <div class="bg-gradient-to-br from-[#0A7380] to-[#064E57] text-white rounded-2xl p-4 shadow-card">
          <div class="text-[11px] uppercase tracking-wider text-teal-100 font-semibold">Global Feature Flags</div>
          <div class="text-2xl font-bold mt-1">{{ activeGlobalCount() }} / {{ featureFlags().length }}</div>
          <div class="text-[11px] text-teal-100 mt-1">Active across workspace</div>
        </div>

        <div class="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-soft">
          <div class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Active Role Access</div>
          <div class="text-2xl font-bold text-slate-900 mt-1">
            {{ featureToggle.enabledCountForActiveRole() }} / {{ featureFlags().length }}
          </div>
          <div class="text-[11px] text-teal-800 font-semibold mt-1">{{ activeRoleDef().displayName }}</div>
        </div>

        <div class="bg-white rounded-2xl p-4 border border-slate-200/80 shadow-soft">
          <div class="text-[11px] uppercase tracking-wider text-slate-400 font-semibold">Audit Trail Events</div>
          <div class="text-2xl font-bold text-slate-900 mt-1">{{ auditLogs().length }}</div>
          <div class="text-[11px] text-slate-500 mt-1">Immutable RBAC &amp; ops logs</div>
        </div>
      </div>

      <!-- Navigation Tabs -->
      <div class="bg-white p-1.5 rounded-2xl border border-slate-200/80 shadow-soft flex flex-wrap gap-1.5">
        <button
          type="button"
          (click)="activeTab.set('matrix')"
          class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
          [ngClass]="activeTab() === 'matrix' ? 'bg-[#1B2C4E] text-white' : 'text-slate-600 hover:bg-slate-100'"
        >
          <app-icon name="shield" [size]="15"></app-icon>
          <span>Role &amp; Feature Matrix</span>
        </button>

        <button
          type="button"
          (click)="activeTab.set('roles')"
          class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
          [ngClass]="activeTab() === 'roles' ? 'bg-[#1B2C4E] text-white' : 'text-slate-600 hover:bg-slate-100'"
        >
          <app-icon name="users" [size]="15"></app-icon>
          <span>Role Profiles &amp; Switcher</span>
        </button>

        <button
          type="button"
          (click)="activeTab.set('backend')"
          class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
          [ngClass]="activeTab() === 'backend' ? 'bg-[#1B2C4E] text-white' : 'text-slate-600 hover:bg-slate-100'"
        >
          <app-icon name="database" [size]="15"></app-icon>
          <span>Supabase Backend, RLS &amp; Functions</span>
        </button>

        <button
          type="button"
          (click)="activeTab.set('audit')"
          class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
          [ngClass]="activeTab() === 'audit' ? 'bg-[#1B2C4E] text-white' : 'text-slate-600 hover:bg-slate-100'"
        >
          <app-icon name="file-text" [size]="15"></app-icon>
          <span>Governance Audit Log ({{ auditLogs().length }})</span>
        </button>
      </div>

      <!-- ================================================================ -->
      <!-- TAB 1: ROLE & FEATURE TOGGLE MATRIX                              -->
      <!-- ================================================================ -->
      @if (activeTab() === 'matrix') {
        <div class="space-y-4">
          @if (!canManageToggles()) {
            <div class="p-4 bg-amber-50 border border-amber-200 rounded-2xl text-xs text-amber-900 flex items-center justify-between gap-4">
              <div class="flex items-center gap-2.5">
                <app-icon name="alert-circle" [size]="18" customClass="text-amber-600 shrink-0"></app-icon>
                <span>
                  Read-only mode: Your active role (<strong>{{ activeRoleDef().displayName }}</strong>) does not have
                  <code class="font-mono font-bold">action.manage_feature_toggles</code> enabled. Switch to Super Admin or System Admin to edit toggles.
                </span>
              </div>
              <button
                type="button"
                (click)="previewRole('super_admin')"
                class="px-3 py-1.5 bg-amber-600 hover:bg-amber-700 text-white rounded-lg font-bold shrink-0 cursor-pointer"
              >
                Switch to Super Admin
              </button>
            </div>
          }

          <!-- Filter & Preset Toolbar -->
          <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft flex flex-col xl:flex-row xl:items-center justify-between gap-4">
            <div class="flex flex-wrap items-center gap-2">
              <div class="relative min-w-[220px]">
                <span class="absolute inset-y-0 left-3 flex items-center text-slate-400">
                  <app-icon name="search" [size]="14"></app-icon>
                </span>
                <input
                  type="text"
                  [ngModel]="searchQuery()"
                  (ngModelChange)="searchQuery.set($event)"
                  placeholder="Search feature key or name..."
                  class="w-full pl-8 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600"
                />
              </div>

              @for (cat of categories; track cat.value) {
                <button
                  type="button"
                  (click)="selectedCategory.set(cat.value)"
                  class="px-3 py-1.5 rounded-xl text-xs font-semibold transition-colors cursor-pointer"
                  [ngClass]="selectedCategory() === cat.value ? 'bg-[#0A7380] text-white' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
                >
                  {{ cat.label }}
                </button>
              }
            </div>

            <!-- Governance Presets -->
            <div class="flex flex-wrap items-center gap-2">
              <span class="text-[11px] font-bold text-slate-400 uppercase tracking-wider">Presets:</span>
              <button
                type="button"
                [disabled]="!canManageToggles()"
                (click)="applyPreset('self_service_plus')"
                class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-teal-50 text-teal-800 hover:bg-teal-100 border border-teal-200 disabled:opacity-40 cursor-pointer"
              >
                Self-Service+
              </button>
              <button
                type="button"
                [disabled]="!canManageToggles()"
                (click)="applyPreset('strict_lockdown')"
                class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-amber-50 text-amber-800 hover:bg-amber-100 border border-amber-200 disabled:opacity-40 cursor-pointer"
              >
                Strict Floor Lockdown
              </button>
              <button
                type="button"
                [disabled]="!canManageToggles()"
                (click)="applyPreset('enterprise_default')"
                class="px-2.5 py-1.5 rounded-lg text-[11px] font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 border border-slate-200 disabled:opacity-40 cursor-pointer"
              >
                Reset Defaults
              </button>
            </div>
          </div>

          <!-- Interactive Role x Feature Matrix Table -->
          <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft overflow-hidden">
            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs border-collapse">
                <thead>
                  <tr class="bg-slate-50 border-b border-slate-200 text-[11px] uppercase tracking-wider text-slate-500">
                    <th class="py-3.5 px-4 min-w-[260px] sticky left-0 bg-slate-50 z-10 border-r border-slate-200">
                      Feature &amp; Key
                    </th>
                    <th class="py-3.5 px-3 text-center min-w-[96px] bg-teal-50/60 text-teal-900 border-r border-slate-200">
                      Global Switch
                    </th>
                    @for (role of roles(); track role.slug) {
                      <th class="py-3.5 px-2.5 text-center min-w-[104px]">
                        <div class="font-bold text-slate-800 normal-case text-xs">{{ role.shortLabel }}</div>
                        <div class="text-[9px] font-mono text-slate-400">
                          {{ featureToggle.getEnabledCount(role.slug) }}/{{ featureFlags().length }}
                        </div>
                      </th>
                    }
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (flag of filteredFlags(); track flag.key) {
                    <tr class="hover:bg-slate-50/70 transition-colors">
                      <!-- Feature Metadata -->
                      <td class="py-3 px-4 sticky left-0 bg-white z-10 border-r border-slate-100">
                        <div class="flex items-center gap-2">
                          <span class="font-bold text-slate-900">{{ flag.name }}</span>
                          @if (flag.isCoreSafety) {
                            <span class="px-1.5 py-0.5 rounded bg-purple-50 text-purple-700 border border-purple-200 text-[9px] font-bold uppercase">
                              Core
                            </span>
                          }
                        </div>
                        <div class="flex items-center gap-2 mt-0.5">
                          <code class="text-[10px] font-mono text-teal-800 bg-teal-50 px-1.5 py-0.2 rounded">
                            {{ flag.key }}
                          </code>
                          <span class="text-[10px] text-slate-400 capitalize">{{ flag.category }}</span>
                        </div>
                        <p class="text-[11px] text-slate-500 mt-1 line-clamp-1">{{ flag.description }}</p>
                      </td>

                      <!-- Global Kill-Switch -->
                      <td class="py-3 px-3 text-center bg-teal-50/20 border-r border-slate-100">
                        <button
                          type="button"
                          [disabled]="!canManageToggles()"
                          (click)="onToggleGlobal(flag)"
                          class="inline-flex items-center justify-center w-12 h-6 rounded-full transition-colors p-0.5 cursor-pointer disabled:opacity-50"
                          [class.bg-teal-700]="flag.isGloballyEnabled"
                          [class.bg-slate-300]="!flag.isGloballyEnabled"
                          [title]="flag.isGloballyEnabled ? 'Globally Enabled' : 'Globally Disabled'"
                        >
                          <span
                            class="w-5 h-5 rounded-full bg-white shadow-sm transition-transform"
                            [class.translate-x-3]="flag.isGloballyEnabled"
                            [class.-translate-x-3]="!flag.isGloballyEnabled"
                          ></span>
                        </button>
                      </td>

                      <!-- Role Cells -->
                      @for (role of roles(); track role.slug) {
                        <td class="py-3 px-2.5 text-center">
                          <button
                            type="button"
                            [disabled]="!canManageToggles()"
                            (click)="onToggleRole(role.slug, flag.key)"
                            class="px-2.5 py-1 rounded-lg text-[10px] font-bold uppercase border transition-all cursor-pointer disabled:opacity-45"
                            [class.bg-emerald-50]="flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.text-emerald-800]="flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.border-emerald-200]="flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.bg-amber-50]="!flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.text-amber-700]="!flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.border-amber-200]="!flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.bg-slate-50]="!featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.text-slate-400]="!featureToggle.isRoleEnabled(role.slug, flag.key)"
                            [class.border-slate-200]="!featureToggle.isRoleEnabled(role.slug, flag.key)"
                          >
                            @if (!flag.isGloballyEnabled && featureToggle.isRoleEnabled(role.slug, flag.key)) {
                              OFF (Global)
                            } @else if (featureToggle.isRoleEnabled(role.slug, flag.key)) {
                              ON
                            } @else {
                              OFF
                            }
                          </button>
                        </td>
                      }
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- ================================================================ -->
      <!-- TAB 2: ENTERPRISE ROLES & LIVE PREVIEW SWITCHER                  -->
      <!-- ================================================================ -->
      @if (activeTab() === 'roles') {
        <div class="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          @for (role of roles(); track role.slug) {
            <div
              class="bg-white rounded-2xl border shadow-soft p-5 flex flex-col justify-between transition-all"
              [ngClass]="supabaseService.currentUser()?.role === role.slug ? 'border-teal-600 ring-2 ring-teal-500/20' : 'border-slate-200/80'"
            >
              <div class="space-y-3">
                <div class="flex items-start justify-between gap-2">
                  <div>
                    <span class="inline-block px-2.5 py-0.5 rounded-md text-[10px] font-bold uppercase border" [ngClass]="role.badgeClass">
                      Level {{ role.hierarchyLevel }} • {{ role.slug }}
                    </span>
                    <h3 class="text-base font-bold text-slate-900 mt-2">{{ role.displayName }}</h3>
                  </div>

                  <div class="text-right">
                    <div class="text-lg font-extrabold text-teal-800 font-mono">
                      {{ featureToggle.getEnabledCount(role.slug) }}/{{ featureFlags().length }}
                    </div>
                    <div class="text-[10px] text-slate-400">Active Toggles</div>
                  </div>
                </div>

                <p class="text-xs text-slate-600 leading-relaxed">{{ role.description }}</p>

                <div class="pt-2 border-t border-slate-100">
                  <div class="text-[10px] font-bold text-slate-400 uppercase tracking-wider mb-1.5">
                    Default Landing Route
                  </div>
                  <code class="text-[11px] font-mono text-teal-800 bg-teal-50 px-2 py-0.5 rounded">
                    {{ role.defaultLandingRoute }}
                  </code>
                </div>
              </div>

              <div class="pt-4 mt-4 border-t border-slate-100 flex items-center justify-between">
                @if (supabaseService.currentUser()?.role === role.slug) {
                  <span class="text-xs font-bold text-emerald-700 flex items-center gap-1.5">
                    <app-icon name="check-circle" [size]="15"></app-icon>
                    <span>Currently Active</span>
                  </span>
                } @else {
                  <span class="text-[11px] text-slate-400">Preview permissions</span>
                }

                <button
                  type="button"
                  (click)="previewRole(role.slug)"
                  class="px-3.5 py-1.5 rounded-xl text-xs font-bold transition-all cursor-pointer"
                  [ngClass]="supabaseService.currentUser()?.role !== role.slug ? 'bg-[#1B2C4E] text-white hover:bg-slate-800' : 'bg-emerald-50 text-emerald-800'"
                >
                  {{ supabaseService.currentUser()?.role === role.slug ? 'Active Role' : 'Switch & Preview' }}
                </button>
              </div>
            </div>
          }
        </div>
      }

      <!-- ================================================================ -->
      <!-- TAB 3: SUPABASE BACKEND, RLS & EDGE FUNCTIONS                    -->
      <!-- ================================================================ -->
      @if (activeTab() === 'backend') {
        <div class="grid grid-cols-1 lg:grid-cols-3 gap-6">
          <div class="lg:col-span-2 space-y-6">
            <!-- Connection Status Card -->
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5">
              <div class="flex items-center justify-between pb-4 border-b border-slate-100">
                <div class="flex items-center gap-3">
                  <div class="w-10 h-10 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center">
                    <app-icon name="database" [size]="20"></app-icon>
                  </div>
                  <div>
                    <h3 class="font-bold text-slate-800 text-sm">Supabase Backend Engine</h3>
                    <p class="text-xs text-slate-500">PostgreSQL 15+ with Realtime replication &amp; RBAC RPCs</p>
                  </div>
                </div>

                <span
                  class="px-2.5 py-1 rounded-full text-xs font-semibold"
                  [ngClass]="supabaseService.isLiveConnected() ? 'bg-emerald-100 text-emerald-800' : 'bg-slate-100 text-slate-700'"
                >
                  {{ supabaseService.isLiveConnected() ? 'Connected & Replicating' : 'Reactive Fallback Active' }}
                </span>
              </div>

              <div class="mt-4 space-y-4 text-xs">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Supabase URL</label>
                  <input
                    type="text"
                    [(ngModel)]="supabaseUrl"
                    placeholder="https://your-project.supabase.co"
                    class="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600 font-mono"
                  />
                </div>

                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Anon / Public API Key</label>
                  <input
                    type="password"
                    [(ngModel)]="supabaseKey"
                    placeholder="eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9..."
                    class="w-full px-3.5 py-2 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600 font-mono"
                  />
                </div>

                <div class="flex justify-end gap-3 pt-2">
                  <button
                    type="button"
                    (click)="saveCredentials()"
                    class="px-4 py-2 bg-teal-800 hover:bg-teal-900 text-white rounded-xl font-semibold shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <app-icon name="check" [size]="14"></app-icon>
                    <span>Save &amp; Test Supabase Sync</span>
                  </button>
                </div>
              </div>
            </div>

            <!-- RLS Policies Reference -->
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5">
              <h3 class="font-bold text-slate-800 text-sm mb-1">Row Level Security (RLS) &amp; RBAC Schema</h3>
              <p class="text-xs text-slate-500 mb-4">Database-enforced policies across core &amp; governance tables</p>

              <div class="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                @for (policy of rlsTables; track policy.table) {
                  <div class="p-3 bg-slate-50 rounded-xl border border-slate-100 flex items-start justify-between gap-2">
                    <div>
                      <span class="font-mono font-bold text-teal-800">{{ policy.table }}</span>
                      <p class="text-[11px] text-slate-500 mt-0.5">{{ policy.rule }}</p>
                    </div>
                    <span class="px-2 py-0.5 bg-emerald-100 text-emerald-800 text-[10px] rounded font-semibold uppercase shrink-0">
                      RLS
                    </span>
                  </div>
                }
              </div>
            </div>
          </div>

          <!-- Right Col: Edge Functions & Migrations -->
          <div class="space-y-6">
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5 space-y-3">
              <h3 class="font-bold text-slate-800 text-sm">Supabase Edge Functions</h3>
              <p class="text-xs text-slate-500">Privileged server endpoints validating <code class="font-mono">has_feature_access()</code></p>

              <div class="space-y-2.5 text-xs">
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="font-mono font-bold text-teal-800">functions/feature-toggles</div>
                  <p class="text-[11px] text-slate-500 mt-0.5">GET effective flags &amp; PATCH global/role toggles with audit logging.</p>
                </div>
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="font-mono font-bold text-teal-800">functions/onboard-employee</div>
                  <p class="text-[11px] text-slate-500 mt-0.5">Creates auth.users + profiles + bank_details atomically via service_role.</p>
                </div>
                <div class="p-3 rounded-xl bg-slate-50 border border-slate-200">
                  <div class="font-mono font-bold text-teal-800">functions/process-payroll</div>
                  <p class="text-[11px] text-slate-500 mt-0.5">Runs monthly batch transitions gated by action.payroll_process.</p>
                </div>
              </div>
            </div>

            <div class="bg-slate-50 rounded-2xl border border-slate-200 p-4 text-xs space-y-2">
              <span class="font-bold text-slate-800">SQL Migration Files:</span>
              <div class="font-mono text-[11px] text-teal-800 bg-white p-2 rounded-lg border border-slate-200 break-all">
                supabase/migrations/20261025000000_apex_opspulse_schema.sql
              </div>
              <div class="font-mono text-[11px] text-teal-800 bg-white p-2 rounded-lg border border-slate-200 break-all">
                supabase/migrations/20261212000000_rbac_feature_toggles_backend.sql
              </div>
            </div>
          </div>
        </div>
      }

      <!-- ================================================================ -->
      <!-- TAB 4: GOVERNANCE AUDIT LOG                                      -->
      <!-- ================================================================ -->
      @if (activeTab() === 'audit') {
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft overflow-hidden">
          <div class="p-4 border-b border-slate-100 flex items-center justify-between">
            <div>
              <h3 class="font-bold text-slate-900 text-sm">RBAC &amp; Operations Audit Ledger</h3>
              <p class="text-xs text-slate-500">Every feature flag toggle, role switch, onboarding, payroll run, and leave decision</p>
            </div>
            <span class="text-[11px] font-mono text-teal-800 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200 font-semibold">
              {{ auditLogs().length }} Recorded Events
            </span>
          </div>

          <div class="divide-y divide-slate-100">
            @for (log of auditLogs(); track log.id) {
              <div class="p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs hover:bg-slate-50/70">
                <div class="space-y-1">
                  <div class="flex flex-wrap items-center gap-2">
                    <span class="px-2 py-0.5 rounded font-mono text-[10px] font-bold bg-[#1B2C4E] text-white">
                      {{ log.action }}
                    </span>
                    <span class="font-bold text-slate-800">{{ log.actor_name }}</span>
                    <span class="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                      {{ log.actor_role }}
                    </span>
                    <span class="text-slate-400">→</span>
                    <code class="text-[11px] font-mono text-teal-800">{{ log.target_id }}</code>
                  </div>
                  <p class="text-slate-600">{{ log.details }}</p>
                </div>

                <div class="text-[11px] font-mono text-slate-400 shrink-0">
                  {{ log.created_at | date:'d MMM yyyy, HH:mm:ss' }}
                </div>
              </div>
            }
          </div>
        </div>
      }
    </div>
  `
})
export class SettingsComponent {
  supabaseService = inject(SupabaseService);
  featureToggle = inject(FeatureToggleService);
  private router = inject(Router);

  activeTab = signal<SettingsTab>('matrix');
  searchQuery = signal<string>('');
  selectedCategory = signal<'all' | FeatureCategory>('all');

  roles = this.featureToggle.roles;
  featureFlags = this.featureToggle.featureFlags;
  activeRoleDef = this.featureToggle.activeRoleDefinition;
  auditLogs = this.featureToggle.auditLogs;

  supabaseUrl = localStorage.getItem('apex_supabase_url') || environment.supabaseUrl;
  supabaseKey = localStorage.getItem('apex_supabase_key') || environment.supabaseKey;

  categories: { label: string; value: 'all' | FeatureCategory }[] = [
    { label: 'All', value: 'all' },
    { label: 'Modules', value: 'modules' },
    { label: 'Workforce', value: 'workforce' },
    { label: 'Operations', value: 'operations' },
    { label: 'Finance', value: 'finance' },
    { label: 'Governance', value: 'governance' }
  ];

  rlsTables = [
    { table: 'public.roles', rule: 'Catalog of 7 hierarchical roles; read all, manage toggle admins' },
    { table: 'public.feature_flags', rule: 'Global kill-switches synced via Realtime to clients' },
    { table: 'public.role_feature_permissions', rule: 'Role-to-feature matrix evaluated by has_feature_access()' },
    { table: 'public.audit_logs', rule: 'Append-only governance log readable by Admin & HR' },
    { table: 'public.profiles', rule: 'Users read self; supervisors/HR read team & full CRUD' },
    { table: 'public.bank_details', rule: 'Strict self-isolation or action.view_all_bank_details' },
    { table: 'public.payroll_records', rule: 'Own payslips or action.payroll_process / HR/Admin' },
    { table: 'public.attendance_logs', rule: 'Realtime publication enabled; self + supervisor oversight' }
  ];

  activeGlobalCount = computed(() =>
    this.featureFlags().filter(f => f.isGloballyEnabled).length
  );

  canManageToggles = computed(() =>
    this.featureToggle.hasFeature('action.manage_feature_toggles')
  );

  filteredFlags = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const cat = this.selectedCategory();
    return this.featureFlags().filter(flag => {
      if (cat !== 'all' && flag.category !== cat) return false;
      if (!q) return true;
      return (
        flag.name.toLowerCase().includes(q) ||
        flag.key.toLowerCase().includes(q) ||
        flag.description.toLowerCase().includes(q)
      );
    });
  });

  async onToggleGlobal(flag: FeatureFlagDefinition) {
    await this.featureToggle.toggleGlobalFeature(flag.key, !flag.isGloballyEnabled);
  }

  async onToggleRole(role: UserRole, key: FeatureKey) {
    const next = !this.featureToggle.isRoleEnabled(role, key);
    await this.featureToggle.toggleRoleFeature(role, key, next);
  }

  async applyPreset(preset: 'enterprise_default' | 'strict_lockdown' | 'self_service_plus') {
    await this.featureToggle.applyPreset(preset);
  }

  previewRole(role: UserRole) {
    this.supabaseService.switchUserRole(role);
    if (!this.featureToggle.hasFeature('module.settings')) {
      this.router.navigateByUrl(this.featureToggle.getFallbackRouteForActiveRole());
    }
  }

  saveCredentials() {
    this.supabaseService.updateSupabaseCredentials(this.supabaseUrl, this.supabaseKey);
  }
}
