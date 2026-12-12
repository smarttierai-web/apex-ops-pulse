import { Component, computed, inject, signal } from '@angular/core';
import { CommonModule } from '@angular/common';
import { RouterModule } from '@angular/router';
import { FormsModule } from '@angular/forms';
import { IconComponent } from '../../shared/components/icon.component';
import { HasFeatureDirective } from '../../shared/directives/has-feature.directive';
import { SupabaseService } from '../../core/services/supabase.service';
import { FeatureToggleService } from '../../core/services/feature-toggle.service';
import { AttendanceOverrideModalComponent } from '../modals/attendance-override-modal.component';
import { DailyActivitySummary, DayActivityStatus } from '../../core/models/workforce.model';

type ActivityViewMode = 'daily_summary' | 'raw_logs';

@Component({
  selector: 'app-attendance',
  standalone: true,
  imports: [CommonModule, RouterModule, FormsModule, IconComponent, HasFeatureDirective, AttendanceOverrideModalComponent],
  template: `
    <div class="space-y-6">
      <!-- Header -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <div class="flex items-center gap-2">
            <span class="w-2 h-2 rounded-full bg-emerald-500 live-beacon"></span>
            <span class="text-xs uppercase font-mono tracking-wider text-teal-800 font-bold">
              Biometric &amp; Shift Activity Ledger
            </span>
          </div>
          <h1 class="text-xl font-bold text-slate-900 tracking-tight mt-0.5">
            Employee Daily Activity, Start &amp; End of Day
          </h1>
          <p class="text-xs text-slate-500 mt-0.5">
            Track first check-in (start of day), breaks, final check-out (end of day), and connected gate telemetry
          </p>
        </div>

        <div class="flex flex-wrap items-center gap-2 self-start">
          <a
            *appHasFeature="'module.biometric'"
            routerLink="/biometric"
            class="px-4 py-2 bg-[#0A7380] hover:bg-[#085a64] text-white text-xs font-semibold rounded-xl shadow-sm transition-all flex items-center gap-1.5"
          >
            <app-icon name="fingerprint" [size]="14"></app-icon>
            <span>Biometric Terminal</span>
          </a>

          <button
            *appHasFeature="'action.attendance_override'"
            type="button"
            (click)="showPunchModal = true"
            class="px-3.5 py-2 bg-white hover:bg-slate-50 text-slate-700 border border-slate-200 text-xs font-semibold rounded-xl transition-all flex items-center gap-1.5 cursor-pointer"
          >
            <app-icon name="radio" [size]="14"></app-icon>
            <span>Manual Override</span>
          </button>
        </div>
      </div>

      <!-- Daily Activity KPI Bar -->
      <div class="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft flex items-center justify-between">
          <div>
            <span class="text-xs text-slate-500">Started Day</span>
            <div class="text-xl font-bold text-slate-900 mt-0.5">{{ startedDayCount() }} / {{ visibleSummaries().length }}</div>
          </div>
          <div class="w-9 h-9 rounded-xl bg-emerald-50 text-emerald-700 flex items-center justify-center">
            <app-icon name="check-circle" [size]="18"></app-icon>
          </div>
        </div>

        <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft flex items-center justify-between">
          <div>
            <span class="text-xs text-slate-500">Currently On Floor</span>
            <div class="text-xl font-bold text-teal-800 mt-0.5">{{ onFloorCount() }} Active</div>
          </div>
          <div class="w-9 h-9 rounded-xl bg-teal-50 text-teal-800 flex items-center justify-center">
            <app-icon name="users" [size]="18"></app-icon>
          </div>
        </div>

        <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft flex items-center justify-between">
          <div>
            <span class="text-xs text-slate-500">Ended Day (Checked Out)</span>
            <div class="text-xl font-bold text-slate-900 mt-0.5">{{ completedDayCount() }} Staff</div>
          </div>
          <div class="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
            <app-icon name="clock" [size]="18"></app-icon>
          </div>
        </div>

        <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft flex items-center justify-between">
          <div>
            <span class="text-xs text-slate-500">Avg Day Duration</span>
            <div class="text-xl font-bold text-slate-900 mt-0.5">{{ avgWorkedLabel() }}</div>
          </div>
          <div class="w-9 h-9 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center">
            <app-icon name="trending-up" [size]="18"></app-icon>
          </div>
        </div>
      </div>

      <!-- Mode Switcher & Filter Toolbar -->
      <div class="bg-white p-4 rounded-2xl border border-slate-200/80 shadow-soft flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <!-- View Mode Tabs -->
        <div class="flex flex-wrap items-center gap-2">
          <button
            type="button"
            (click)="viewMode.set('daily_summary')"
            class="px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            [ngClass]="viewMode() === 'daily_summary' ? 'bg-[#1B2C4E] text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
          >
            Start &amp; End of Day Summary
          </button>
          <button
            type="button"
            (click)="viewMode.set('raw_logs')"
            class="px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer"
            [ngClass]="viewMode() === 'raw_logs' ? 'bg-[#1B2C4E] text-white shadow-xs' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
          >
            Chronological Punch Stream ({{ filteredLogs().length }})
          </button>
        </div>

        <!-- Filters -->
        <div class="flex flex-wrap items-center gap-2">
          <input
            type="date"
            [ngModel]="selectedDate()"
            (ngModelChange)="selectedDate.set($event)"
            class="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 focus:outline-none focus:ring-2 focus:ring-teal-600"
          />

          <input
            type="text"
            [ngModel]="searchQuery()"
            (ngModelChange)="searchQuery.set($event)"
            placeholder="Search employee or badge..."
            class="px-3 py-1.5 text-xs rounded-xl border border-slate-200 focus:outline-none focus:ring-2 focus:ring-teal-600 min-w-[180px]"
          />

          @if (viewMode() === 'daily_summary') {
            <select
              [ngModel]="statusFilter()"
              (ngModelChange)="statusFilter.set($event)"
              class="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="all">All Day Statuses</option>
              <option value="on_floor">On Floor (Active)</option>
              <option value="completed_day">Completed Day (Ended)</option>
              <option value="on_break">On Break</option>
              <option value="not_started">Not Started</option>
            </select>
          } @else {
            <select
              [ngModel]="filterType()"
              (ngModelChange)="filterType.set($event)"
              class="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
            >
              <option value="all">All Punches</option>
              <option value="check_in">Check Ins</option>
              <option value="break">Breaks</option>
              <option value="check_out">Check Outs</option>
            </select>
          }
        </div>
      </div>

      <!-- ================================================================ -->
      <!-- VIEW 1: START OF DAY & END OF DAY ACTIVITY TABLE                 -->
      <!-- ================================================================ -->
      @if (viewMode() === 'daily_summary') {
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50/90 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th class="py-3.5 px-4">Employee</th>
                  <th class="py-3.5 px-4">Start of Day (In)</th>
                  <th class="py-3.5 px-4">End of Day (Out)</th>
                  <th class="py-3.5 px-4">Activity Timeline</th>
                  <th class="py-3.5 px-4">Total Duration</th>
                  <th class="py-3.5 px-4">Day Status</th>
                  <th class="py-3.5 px-4 text-right">Details</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (row of filteredSummaries(); track row.user_id) {
                  <tr class="hover:bg-slate-50/80 transition-colors">
                    <td class="py-3.5 px-4">
                      <div class="flex items-center gap-3">
                        <img
                          [src]="row.employee.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'"
                          [alt]="row.employee.first_name"
                          class="w-9 h-9 rounded-full object-cover ring-1 ring-slate-200"
                        />
                        <div>
                          <div class="font-bold text-slate-900">{{ row.employee.first_name }} {{ row.employee.last_name }}</div>
                          <div class="text-[10px] font-mono text-teal-800 font-semibold">
                            {{ row.employee.employee_id }} • {{ row.employee.department }}
                          </div>
                        </div>
                      </div>
                    </td>

                    <!-- Start of Day -->
                    <td class="py-3.5 px-4">
                      <div class="font-mono font-bold text-emerald-800">{{ row.day_start_label }}</div>
                      <div class="text-[10px] text-slate-400 truncate max-w-[150px]">{{ row.day_start_gate }}</div>
                    </td>

                    <!-- End of Day -->
                    <td class="py-3.5 px-4">
                      <div
                        class="font-mono font-bold"
                        [ngClass]="row.day_status === 'completed_day' ? 'text-rose-700' : 'text-slate-600'"
                      >
                        {{ row.day_end_label }}
                      </div>
                      <div class="text-[10px] text-slate-400 truncate max-w-[150px]">{{ row.day_end_gate }}</div>
                    </td>

                    <!-- Mini Activity Chips -->
                    <td class="py-3.5 px-4">
                      @if (row.punches.length > 0) {
                        <div class="flex flex-wrap items-center gap-1 max-w-[260px]">
                          @for (p of row.punches; track p.id) {
                            <span
                              class="px-1.5 py-0.5 rounded font-mono text-[10px] font-bold"
                              [ngClass]="
                                p.type === 'check_in'
                                  ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                                  : p.type === 'break'
                                    ? 'bg-amber-50 text-amber-800 border border-amber-200'
                                    : 'bg-rose-50 text-rose-800 border border-rose-200'
                              "
                            >
                              {{ formatShortTime(p.recorded_at || p.timestamp) }}
                              {{ p.type === 'check_in' ? 'IN' : p.type === 'break' ? 'BRK' : 'OUT' }}
                            </span>
                          }
                        </div>
                      } @else {
                        <span class="text-[11px] text-slate-400 italic">No punches recorded</span>
                      }
                    </td>

                    <!-- Total Worked Duration -->
                    <td class="py-3.5 px-4 font-mono font-bold text-slate-800">
                      {{ row.worked_duration_label }}
                    </td>

                    <!-- Status Badge -->
                    <td class="py-3.5 px-4">
                      <span
                        class="inline-flex items-center px-2.5 py-0.5 rounded-full text-[10px] font-bold uppercase"
                        [ngClass]="{
                          'bg-emerald-50 text-emerald-800 border border-emerald-200': row.day_status === 'on_floor',
                          'bg-teal-50 text-teal-800 border border-teal-200': row.day_status === 'completed_day',
                          'bg-amber-50 text-amber-800 border border-amber-200': row.day_status === 'on_break',
                          'bg-slate-100 text-slate-500': row.day_status === 'not_started'
                        }"
                      >
                        {{ row.day_status.replace('_', ' ') }}
                      </span>
                    </td>

                    <td class="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        (click)="inspectedSummary.set(row)"
                        class="text-xs font-bold text-teal-800 hover:text-teal-950 hover:underline cursor-pointer"
                      >
                        Timeline →
                      </button>
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- ================================================================ -->
      <!-- VIEW 2: RAW CHRONOLOGICAL PUNCH STREAM                           -->
      <!-- ================================================================ -->
      @if (viewMode() === 'raw_logs') {
        <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft overflow-hidden">
          <div class="overflow-x-auto">
            <table class="w-full text-left text-xs">
              <thead class="bg-slate-50/80 border-b border-slate-200 text-slate-500 font-semibold uppercase tracking-wider text-[11px]">
                <tr>
                  <th class="py-3.5 px-4">Workforce Member</th>
                  <th class="py-3.5 px-4">Shift &amp; Department</th>
                  <th class="py-3.5 px-4">Machine / Method</th>
                  <th class="py-3.5 px-4">Timestamp</th>
                  <th class="py-3.5 px-4">Notes / Gate</th>
                  <th class="py-3.5 px-4 text-right">Status</th>
                </tr>
              </thead>
              <tbody class="divide-y divide-slate-100">
                @for (log of filteredLogs(); track log.id) {
                  <tr class="hover:bg-slate-50/80 transition-colors">
                    <td class="py-3.5 px-4">
                      <div class="flex items-center gap-3">
                        <img
                          [src]="log.user_profile?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'"
                          [alt]="log.user_profile?.first_name || 'Staff'"
                          class="w-8 h-8 rounded-full object-cover ring-1 ring-slate-200"
                        />
                        <div>
                          <div class="font-bold text-slate-800">{{ log.user_profile?.first_name }} {{ log.user_profile?.last_name }}</div>
                          <div class="text-[10px] font-mono text-slate-400">{{ log.user_profile?.employee_id }}</div>
                        </div>
                      </div>
                    </td>
                    <td class="py-3.5 px-4">
                      <div class="text-slate-700 font-medium">{{ log.user_profile?.department }}</div>
                      <div class="text-[10px] text-slate-400">{{ log.user_profile?.shift }}</div>
                    </td>
                    <td class="py-3.5 px-4">
                      <span class="inline-flex items-center gap-1 font-mono uppercase text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-semibold">
                        <app-icon name="radio" [size]="11"></app-icon>
                        {{ log.device_code || log.method }}
                      </span>
                    </td>
                    <td class="py-3.5 px-4 text-slate-700 font-medium font-mono">
                      {{ log.timestamp }}
                    </td>
                    <td class="py-3.5 px-4 text-slate-500 text-[11px]">
                      {{ log.notes || log.gate_name || 'Line Scanner Auto-Verified' }}
                    </td>
                    <td class="py-3.5 px-4 text-right">
                      @if (log.type === 'check_in') {
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#DEF7EC] text-[#03543F]">
                          Checked In
                        </span>
                      } @else if (log.type === 'check_out') {
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-[#FDE8E8] text-[#9B1C1C]">
                          Checked Out
                        </span>
                      } @else {
                        <span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-[11px] font-semibold bg-amber-50 text-amber-700">
                          Break
                        </span>
                      }
                    </td>
                  </tr>
                }
              </tbody>
            </table>
          </div>
        </div>
      }

      <!-- ================================================================ -->
      <!-- MODAL: EMPLOYEE START-TO-END DAY TIMELINE INSPECTOR              -->
      <!-- ================================================================ -->
      @if (inspectedSummary()) {
        <div class="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-950/60 backdrop-blur-sm">
          <div class="bg-white rounded-2xl shadow-2xl border border-slate-200 w-full max-w-lg overflow-hidden flex flex-col max-h-[88vh]">
            <div class="px-6 py-4 bg-[#1B2C4E] text-white flex items-center justify-between">
              <div>
                <h3 class="font-bold text-sm">
                  {{ inspectedSummary()?.employee?.first_name }} {{ inspectedSummary()?.employee?.last_name }} — Day Timeline
                </h3>
                <p class="text-[11px] text-teal-200 font-mono">
                  {{ inspectedSummary()?.activity_date }} • {{ inspectedSummary()?.employee?.employee_id }}
                </p>
              </div>
              <button
                type="button"
                (click)="inspectedSummary.set(null)"
                class="text-slate-300 hover:text-white p-1 cursor-pointer"
              >
                <app-icon name="x" [size]="18"></app-icon>
              </button>
            </div>

            <div class="p-6 overflow-y-auto space-y-5">
              <div class="grid grid-cols-3 gap-3 text-center text-xs">
                <div class="p-3 rounded-xl bg-emerald-50 border border-emerald-200">
                  <div class="text-[10px] uppercase font-bold text-emerald-700">Day Start</div>
                  <div class="font-mono font-extrabold text-emerald-950 text-sm mt-0.5">{{ inspectedSummary()?.day_start_label }}</div>
                </div>
                <div class="p-3 rounded-xl bg-rose-50 border border-rose-200">
                  <div class="text-[10px] uppercase font-bold text-rose-700">Day End</div>
                  <div class="font-mono font-extrabold text-rose-950 text-sm mt-0.5">{{ inspectedSummary()?.day_end_label }}</div>
                </div>
                <div class="p-3 rounded-xl bg-teal-50 border border-teal-200">
                  <div class="text-[10px] uppercase font-bold text-teal-700">Worked</div>
                  <div class="font-mono font-extrabold text-teal-950 text-sm mt-0.5">{{ inspectedSummary()?.worked_duration_label }}</div>
                </div>
              </div>

              <div class="space-y-3">
                <div class="text-xs font-bold text-slate-700 uppercase tracking-wider">Chronological Machine Events</div>
                @for (evt of inspectedSummary()?.punches || []; track evt.id; let idx = $index) {
                  <div class="flex items-start gap-3 p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs">
                    <span class="w-6 h-6 rounded-full bg-[#1B2C4E] text-white font-mono text-[10px] font-bold flex items-center justify-center shrink-0">
                      {{ idx + 1 }}
                    </span>
                    <div class="flex-1">
                      <div class="flex items-center justify-between">
                        <span class="font-bold uppercase text-slate-900">
                          {{ evt.type === 'check_in' ? 'Start / Check In' : evt.type === 'break' ? 'Break' : 'End / Check Out' }}
                        </span>
                        <span class="font-mono font-bold text-teal-800">{{ formatShortTime(evt.recorded_at || evt.timestamp) }}</span>
                      </div>
                      <div class="text-[11px] text-slate-500 mt-0.5">
                        {{ evt.device_code || evt.method }} • {{ evt.notes || evt.gate_name || 'Verified Biometric Gate' }}
                      </div>
                    </div>
                  </div>
                }
                @if ((inspectedSummary()?.punches || []).length === 0) {
                  <div class="py-6 text-center text-xs text-slate-400 italic">
                    No activity events logged for this date.
                  </div>
                }
              </div>
            </div>
          </div>
        </div>
      }

      @if (showPunchModal) {
        <app-attendance-override-modal (close)="showPunchModal = false"></app-attendance-override-modal>
      }
    </div>
  `
})
export class AttendanceComponent {
  private supabaseService = inject(SupabaseService);
  private featureToggle = inject(FeatureToggleService);

  metrics = this.supabaseService.metrics;
  viewMode = signal<ActivityViewMode>('daily_summary');
  selectedDate = signal<string>(new Date().toISOString().slice(0, 10));
  searchQuery = signal<string>('');
  statusFilter = signal<'all' | DayActivityStatus>('all');
  filterType = signal<'all' | 'check_in' | 'check_out' | 'break'>('all');
  inspectedSummary = signal<DailyActivitySummary | null>(null);
  showPunchModal = false;

  canViewTeamActivity = computed(() =>
    this.featureToggle.hasAnyFeature(['action.attendance_override', 'action.employee_edit_any', 'module.dashboard'])
  );

  visibleSummaries = computed(() => {
    const all = this.supabaseService.getDailyActivityForDate(this.selectedDate());
    if (this.canViewTeamActivity()) return all;
    const me = this.supabaseService.currentUser();
    return me ? all.filter(r => r.user_id === me.id) : all;
  });

  filteredSummaries = computed(() => {
    const q = this.searchQuery().trim().toLowerCase();
    const st = this.statusFilter();
    return this.visibleSummaries().filter(row => {
      if (st !== 'all' && row.day_status !== st) return false;
      if (!q) return true;
      const full = `${row.employee.first_name} ${row.employee.last_name} ${row.employee.employee_id} ${row.employee.department}`.toLowerCase();
      return full.includes(q);
    });
  });

  startedDayCount = computed(() =>
    this.visibleSummaries().filter(r => r.day_start_at !== null).length
  );

  onFloorCount = computed(() =>
    this.visibleSummaries().filter(r => r.day_status === 'on_floor').length
  );

  completedDayCount = computed(() =>
    this.visibleSummaries().filter(r => r.day_status === 'completed_day').length
  );

  avgWorkedLabel = computed(() => {
    const active = this.visibleSummaries().filter(r => r.worked_minutes > 0);
    if (active.length === 0) return '0h 00m';
    const avg = Math.round(active.reduce((sum, r) => sum + r.worked_minutes, 0) / active.length);
    return `${Math.floor(avg / 60)}h ${(avg % 60).toString().padStart(2, '0')}m`;
  });

  filteredLogs = computed(() => {
    let logs = this.supabaseService.attendanceLogs();
    if (!this.canViewTeamActivity()) {
      const me = this.supabaseService.currentUser();
      if (me) logs = logs.filter(l => l.user_id === me.id);
    }
    const q = this.searchQuery().trim().toLowerCase();
    if (q) {
      logs = logs.filter(l =>
        `${l.user_profile?.first_name} ${l.user_profile?.last_name} ${l.user_profile?.employee_id}`
          .toLowerCase()
          .includes(q)
      );
    }
    const ft = this.filterType();
    if (ft === 'all') return logs;
    return logs.filter(l => l.type === ft);
  });

  formatShortTime(isoOrDisplay: string): string {
    const parsed = new Date(isoOrDisplay);
    if (!isNaN(parsed.getTime()) && isoOrDisplay.includes('T')) {
      return parsed.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    }
    return isoOrDisplay;
  }
}
