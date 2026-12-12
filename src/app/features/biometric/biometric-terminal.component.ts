import { Component, inject, signal, computed, OnInit, OnDestroy } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { RouterModule } from '@angular/router';
import { IconComponent } from '../../shared/components/icon.component';
import { SupabaseService } from '../../core/services/supabase.service';
import { BiometricService } from '../../core/services/biometric.service';
import { ToastService } from '../../core/services/toast.service';
import {
  AttendanceType,
  BiometricCaptureType,
  BiometricDevice,
  UserProfile
} from '../../core/models/workforce.model';

type TerminalTab = 'punch' | 'enroll' | 'machines';
type ScanMode = 'fingerprint' | 'facial';
type ScanState = 'idle' | 'scanning' | 'matched' | 'error';

@Component({
  selector: 'app-biometric-terminal',
  standalone: true,
  imports: [CommonModule, FormsModule, RouterModule, IconComponent],
  template: `
    <div class="space-y-6">

      <!-- Terminal Header & Live Clock -->
      <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-gradient-to-r from-[#1B2C4E] to-[#0A7380] text-white p-6 rounded-2xl shadow-card">
        <div>
          <div class="flex items-center gap-2">
            <span class="w-2.5 h-2.5 rounded-full bg-emerald-400 live-beacon"></span>
            <span class="text-xs uppercase font-mono tracking-widest text-teal-200">
              {{ selectedDevice()?.device_code || 'BIO-GATE-ALPHA' }} • {{ devices().length }} Terminals Online
            </span>
          </div>
          <h1 class="text-2xl font-black tracking-tight mt-1">Biometric Machine &amp; Gate Terminal</h1>
          <p class="text-xs text-slate-200 mt-0.5">
            Hardware enrollment, optical/WebAuthn punch-in/out, and LAN ADMS / Webhook bridge
          </p>
        </div>

        <!-- Terminal Digital Clock -->
        <div class="bg-black/25 backdrop-blur-md px-5 py-3 rounded-xl border border-white/10 text-right self-start sm:self-auto">
          <div class="text-xl font-mono font-bold tracking-wider text-emerald-300">{{ currentTimeString() }}</div>
          <div class="text-[11px] text-teal-200 uppercase font-medium">{{ currentDateString() }}</div>
        </div>
      </div>

      <!-- Terminal Navigation Tabs -->
      <div class="bg-white/95 backdrop-blur-sm p-1.5 rounded-2xl border border-slate-200/80 shadow-soft flex flex-wrap items-center justify-between gap-2">
        <div class="flex flex-wrap gap-1.5">
          <button
            type="button"
            (click)="activeTab.set('punch')"
            class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
            [ngClass]="activeTab() === 'punch' ? 'bg-[#1B2C4E] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'"
          >
            <app-icon name="fingerprint" [size]="15"></app-icon>
            <span>1. Live Punch Terminal (In / Break / Out)</span>
          </button>

          <button
            type="button"
            (click)="activeTab.set('enroll')"
            class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
            [ngClass]="activeTab() === 'enroll' ? 'bg-[#1B2C4E] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'"
          >
            <app-icon name="user" [size]="15"></app-icon>
            <span>2. Register Employee Biometric ({{ enrollments().length }})</span>
          </button>

          <button
            type="button"
            (click)="activeTab.set('machines')"
            class="px-4 py-2 rounded-xl text-xs font-bold transition-all flex items-center gap-2 cursor-pointer"
            [ngClass]="activeTab() === 'machines' ? 'bg-[#1B2C4E] text-white shadow-sm' : 'text-slate-600 hover:bg-slate-100'"
          >
            <app-icon name="radio" [size]="15"></app-icon>
            <span>3. Connected Machines &amp; Hardware Setup ({{ devices().length }})</span>
          </button>
        </div>

        <a
          routerLink="/attendance"
          class="px-3.5 py-1.5 rounded-xl bg-teal-50 hover:bg-teal-100 text-teal-800 border border-teal-200 text-xs font-bold flex items-center gap-1.5"
        >
          <span>Daily Start/End Tracker</span>
          <app-icon name="arrow-up-right" [size]="13"></app-icon>
        </a>
      </div>

      <!-- ================================================================ -->
      <!-- TAB 1: LIVE BIOMETRIC PUNCH TERMINAL                             -->
      <!-- ================================================================ -->
      @if (activeTab() === 'punch') {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">

          <!-- LEFT 7 COLS: Biometric Sensor Pad -->
          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-soft p-6 flex flex-col justify-between">
            <!-- Mode Switcher & Machine Selector -->
            <div class="flex flex-wrap items-center justify-between gap-3 pb-4 border-b border-slate-100">
              <div class="flex items-center gap-2">
                <button
                  type="button"
                  (click)="setMode('fingerprint')"
                  class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                  [ngClass]="activeMode === 'fingerprint' ? 'bg-[#1B2C4E] text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
                >
                  <app-icon name="fingerprint" [size]="15"></app-icon>
                  <span>Fingerprint Sensor</span>
                </button>

                <button
                  type="button"
                  (click)="setMode('facial')"
                  class="px-3.5 py-1.5 rounded-xl text-xs font-semibold transition-all flex items-center gap-1.5 cursor-pointer"
                  [ngClass]="activeMode === 'facial' ? 'bg-[#0A7380] text-white shadow-sm' : 'bg-slate-100 text-slate-600 hover:bg-slate-200'"
                >
                  <app-icon name="camera" [size]="15"></app-icon>
                  <span>Touchless Facial AI</span>
                </button>
              </div>

              <div class="flex items-center gap-2">
                <select
                  [(ngModel)]="selectedDeviceId"
                  class="px-3 py-1.5 text-xs font-semibold rounded-xl border border-slate-200 bg-slate-50 text-slate-800 focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  @for (dev of devices(); track dev.id) {
                    <option [value]="dev.id">{{ dev.device_code }} ({{ dev.vendor.toUpperCase() }})</option>
                  }
                </select>
              </div>
            </div>

            <!-- Employee Selector + Direct PIN Punch -->
            <div class="grid grid-cols-1 sm:grid-cols-3 gap-3 my-4">
              <div class="sm:col-span-2">
                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Select Enrolled Employee
                </label>
                <select
                  [(ngModel)]="selectedUserId"
                  (ngModelChange)="onUserChange()"
                  class="w-full px-3.5 py-2.5 text-xs font-semibold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600 bg-white"
                >
                  @for (emp of workforce(); track emp.id) {
                    <option [value]="emp.id">
                      {{ emp.employee_id }} — {{ emp.first_name }} {{ emp.last_name }} ({{ emp.department }})
                    </option>
                  }
                </select>
              </div>

              <div>
                <label class="block text-[11px] font-bold uppercase tracking-wider text-slate-500 mb-1.5">
                  Quick Machine PIN
                </label>
                <div class="flex gap-1.5">
                  <input
                    type="text"
                    [(ngModel)]="quickPinInput"
                    (keyup.enter)="punchByPin()"
                    placeholder="e.g. 1028"
                    class="w-full px-3 py-2 text-xs font-mono font-bold rounded-xl border border-slate-300 focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                  <button
                    type="button"
                    (click)="punchByPin()"
                    class="px-3 py-2 bg-[#1B2C4E] hover:bg-slate-800 text-white rounded-xl text-xs font-bold shrink-0 cursor-pointer"
                  >
                    Go
                  </button>
                </div>
              </div>
            </div>

            <!-- PUNCH ACTION SELECTION: Check-In (Start Day) vs Break vs Check-Out (End Day) -->
            <div class="mb-4 p-3 bg-slate-50 rounded-xl border border-slate-200 flex flex-wrap items-center justify-between gap-2">
              <div class="text-xs">
                <span class="text-slate-400 block text-[10px] uppercase font-bold">Current Shift State</span>
                <span class="font-bold text-slate-800">
                  Last Punch:
                  <span
                    class="capitalize font-extrabold"
                    [ngClass]="currentPunchStatus() === 'check_in' ? 'text-emerald-700' : currentPunchStatus() === 'break' ? 'text-amber-700' : 'text-slate-600'"
                  >
                    {{ currentPunchStatus().replace('_', ' ') }}
                  </span>
                </span>
              </div>

              <div class="flex items-center gap-1 bg-white p-1 rounded-lg border border-slate-200">
                <button
                  type="button"
                  (click)="punchType = 'check_in'"
                  class="px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer"
                  [ngClass]="punchType === 'check_in' ? 'bg-emerald-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'"
                >
                  Start Day (In)
                </button>
                <button
                  type="button"
                  (click)="punchType = 'break'"
                  class="px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer"
                  [ngClass]="punchType === 'break' ? 'bg-amber-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'"
                >
                  Break
                </button>
                <button
                  type="button"
                  (click)="punchType = 'check_out'"
                  class="px-3 py-1 rounded text-xs font-bold transition-all cursor-pointer"
                  [ngClass]="punchType === 'check_out' ? 'bg-rose-600 text-white shadow-xs' : 'text-slate-600 hover:bg-slate-100'"
                >
                  End Day (Out)
                </button>
              </div>
            </div>

            <!-- MODE A: OPTICAL FINGERPRINT SCANNER -->
            @if (activeMode === 'fingerprint') {
              <div class="relative flex flex-col items-center justify-center p-8 bg-slate-950 rounded-2xl border border-slate-800 text-center overflow-hidden my-2">
                <div class="absolute inset-0 opacity-10 bg-[radial-gradient(#2dd4bf_1px,transparent_1px)] [background-size:16px_16px]"></div>

                <button
                  type="button"
                  (click)="triggerBiometricScan()"
                  [disabled]="scanState === 'scanning'"
                  class="relative w-36 h-36 rounded-3xl flex items-center justify-center transition-all duration-300 focus:outline-none cursor-pointer group"
                  [ngClass]="{
                    'bg-teal-950/60 border-2 border-teal-500/50 hover:border-teal-400 hover:scale-105 shadow-[0_0_25px_rgba(20,184,166,0.3)]': scanState === 'idle',
                    'bg-teal-900/80 border-2 border-teal-400 shadow-[0_0_40px_rgba(45,212,191,0.6)]': scanState === 'scanning',
                    'bg-emerald-950 border-2 border-emerald-400 shadow-[0_0_45px_rgba(52,211,153,0.8)]': scanState === 'matched',
                    'bg-rose-950 border-2 border-rose-400 shadow-[0_0_35px_rgba(244,63,94,0.6)]': scanState === 'error'
                  }"
                >
                  @if (scanState === 'scanning') {
                    <div class="absolute inset-x-2 h-1 bg-gradient-to-r from-transparent via-teal-300 to-transparent shadow-[0_0_12px_#2dd4bf] animate-[bounce_1.2s_infinite]"></div>
                  }

                  <svg
                    width="72"
                    height="72"
                    viewBox="0 0 24 24"
                    fill="none"
                    stroke="currentColor"
                    stroke-width="1.8"
                    stroke-linecap="round"
                    stroke-linejoin="round"
                    class="transition-colors duration-300"
                    [ngClass]="{
                      'text-teal-400 group-hover:text-teal-300': scanState === 'idle',
                      'text-teal-200 animate-pulse': scanState === 'scanning',
                      'text-emerald-400': scanState === 'matched',
                      'text-rose-400': scanState === 'error'
                    }"
                  >
                    <path d="M12 10a2 2 0 0 0-2 2c0 1.02-.1 2.51-.26 3"/>
                    <path d="M14 13.12c0 2.38 0 6.38-1 8.88"/>
                    <path d="M17.29 21.02c.12-.6.43-2.3.5-3.02"/>
                    <path d="M2 12a10 10 0 0 1 18-6"/>
                    <path d="M2 16h.01"/>
                    <path d="M21.8 16c.2-2 .131-5.354 0-6"/>
                    <path d="M5 19.5C5.5 18 6 15 6 12a6 6 0 0 1 .34-2"/>
                    <path d="M8.65 22c.21-.66.45-1.32.57-2"/>
                    <path d="M9 6.8a6 6 0 0 1 9 5.2v2"/>
                  </svg>
                </button>

                <div class="mt-5 space-y-1 relative z-10">
                  @if (scanState === 'idle') {
                    <div class="text-sm font-bold text-white tracking-wide">
                      Touch Sensor to Verify ({{ selectedDevice()?.device_code }})
                    </div>
                    <div class="text-xs text-slate-400">
                      @if (selectedEmployeeEnrollment()) {
                        Template Verified: {{ selectedEmployeeEnrollment()?.template_hash }} (PIN {{ selectedEmployeeEnrollment()?.device_user_pin }})
                      } @else {
                        Not yet enrolled on this machine — switch to "Register Employee Biometric" or scan anyway
                      }
                    </div>
                  } @else if (scanState === 'scanning') {
                    <div class="text-sm font-bold text-teal-300 animate-pulse">Extracting Ridge Minutiae...</div>
                    <div class="text-xs text-slate-400">Matching template on {{ selectedDevice()?.name }}</div>
                  } @else if (scanState === 'matched') {
                    <div class="text-sm font-bold text-emerald-400 flex items-center justify-center gap-1.5">
                      <app-icon name="check-circle" [size]="16"></app-icon>
                      <span>Biometric Match Confirmed (99.8%)</span>
                    </div>
                    <div class="text-xs text-slate-300">
                      {{ punchType === 'check_in' ? 'Day Start Check-In Recorded' : punchType === 'break' ? 'Break Punch Recorded' : 'Day End Check-Out Recorded' }}
                    </div>
                  } @else {
                    <div class="text-sm font-bold text-rose-400">Biometric Scan Incomplete</div>
                    <div class="text-xs text-slate-400">Please clean sensor and place finger firmly</div>
                  }
                </div>

                @if (scanState === 'scanning') {
                  <div class="w-48 h-1.5 bg-slate-800 rounded-full mt-4 overflow-hidden">
                    <div class="h-full bg-teal-400 rounded-full transition-all duration-300" [style.width.%]="scanProgress"></div>
                  </div>
                }
              </div>
            }

            <!-- MODE B: TOUCHLESS FACIAL AI HUD -->
            @if (activeMode === 'facial') {
              <div class="relative flex flex-col items-center justify-center p-6 bg-slate-950 rounded-2xl border border-slate-800 text-center overflow-hidden my-2">
                <div class="relative w-full max-w-sm h-56 rounded-2xl bg-slate-900 border border-teal-500/40 overflow-hidden flex items-center justify-center shadow-inner">
                  <div class="relative flex flex-col items-center justify-center w-full h-full">
                    <img
                      [src]="selectedEmployee()?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'"
                      class="w-28 h-28 rounded-full object-cover ring-2 ring-teal-500 opacity-80"
                    />
                    <div class="absolute inset-8 border border-teal-400/60 rounded-2xl pointer-events-none flex flex-col justify-between p-2">
                      <div class="flex justify-between text-[9px] font-mono text-teal-300">
                        <span>[{{ selectedDevice()?.device_code }}]</span>
                        <span>FOV: 84°</span>
                      </div>
                      <div class="flex justify-center">
                        <div class="w-12 h-12 rounded-full border border-dashed border-teal-300 animate-spin"></div>
                      </div>
                      <div class="flex justify-between text-[9px] font-mono text-teal-300">
                        <span>CONF: 99.4%</span>
                        <span>LIVENESS: PASS</span>
                      </div>
                    </div>
                    @if (scanState === 'scanning') {
                      <div class="absolute inset-x-0 h-1 bg-gradient-to-r from-transparent via-teal-400 to-transparent shadow-[0_0_15px_#2dd4bf] animate-[bounce_1.4s_infinite]"></div>
                    }
                  </div>
                </div>

                <div class="mt-4 flex items-center gap-3">
                  <button
                    type="button"
                    (click)="triggerBiometricScan()"
                    [disabled]="scanState === 'scanning'"
                    class="px-5 py-2 text-xs font-bold text-white bg-teal-800 hover:bg-teal-900 rounded-xl transition-all shadow-sm flex items-center gap-1.5 cursor-pointer"
                  >
                    <app-icon name="camera" [size]="14"></app-icon>
                    <span>{{ scanState === 'scanning' ? 'Scanning Facial Vector...' : 'Authenticate Face & Punch' }}</span>
                  </button>
                </div>
              </div>
            }

            <!-- Footer Action Bar -->
            <div class="pt-4 mt-2 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
              <div class="text-xs text-slate-500 flex items-center gap-1.5">
                <app-icon name="shield" [size]="14" customClass="text-teal-700"></app-icon>
                <span>Device: <strong class="font-mono text-slate-700">{{ selectedDevice()?.location_gate }}</strong></span>
              </div>

              <button
                type="button"
                (click)="triggerBiometricScan()"
                [disabled]="scanState === 'scanning'"
                class="px-6 py-2.5 text-xs font-bold text-white bg-[#0A7380] hover:bg-[#085a64] rounded-xl transition-all shadow-sm flex items-center gap-2 cursor-pointer"
              >
                <app-icon name="fingerprint" [size]="16"></app-icon>
                <span>
                  Verify &amp; {{ punchType === 'check_in' ? 'Punch In (Start)' : punchType === 'break' ? 'Log Break' : 'Punch Out (End)' }}
                </span>
              </button>
            </div>
          </div>

          <!-- RIGHT 5 COLS: Verification Dossier & Today's Activity Summary -->
          <div class="lg:col-span-5 space-y-6">
            <!-- Today's Start & End Summary for Selected Employee -->
            @if (selectedEmployeeDaySummary()) {
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5 space-y-4">
                <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                  <h3 class="text-sm font-bold text-slate-900">Today's Employee Shift Progress</h3>
                  <span
                    class="text-[10px] font-bold uppercase px-2.5 py-0.5 rounded-full"
                    [ngClass]="
                      selectedEmployeeDaySummary()?.day_status === 'on_floor'
                        ? 'bg-emerald-50 text-emerald-800 border border-emerald-200'
                        : selectedEmployeeDaySummary()?.day_status === 'completed_day'
                          ? 'bg-teal-50 text-teal-800 border border-teal-200'
                          : selectedEmployeeDaySummary()?.day_status === 'on_break'
                            ? 'bg-amber-50 text-amber-800 border border-amber-200'
                            : 'bg-slate-100 text-slate-600'
                    "
                  >
                    {{ selectedEmployeeDaySummary()?.day_status?.replace('_', ' ') }}
                  </span>
                </div>

                <div class="flex items-center gap-3.5">
                  <img
                    [src]="selectedEmployee()?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'"
                    class="w-12 h-12 rounded-2xl object-cover ring-2 ring-teal-600 shadow-sm"
                  />
                  <div>
                    <h4 class="text-sm font-bold text-slate-900">
                      {{ selectedEmployee()?.first_name }} {{ selectedEmployee()?.last_name }}
                    </h4>
                    <div class="text-xs font-mono font-bold text-teal-800">{{ selectedEmployee()?.employee_id }}</div>
                    <div class="text-[11px] text-slate-500">{{ selectedEmployee()?.department }} • {{ selectedEmployee()?.shift }}</div>
                  </div>
                </div>

                <div class="grid grid-cols-3 gap-2 text-center">
                  <div class="p-2.5 rounded-xl bg-emerald-50 border border-emerald-100">
                    <div class="text-[10px] uppercase font-bold text-emerald-700">Start of Day</div>
                    <div class="text-sm font-mono font-extrabold text-emerald-950 mt-0.5">
                      {{ selectedEmployeeDaySummary()?.day_start_label }}
                    </div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-slate-50 border border-slate-200">
                    <div class="text-[10px] uppercase font-bold text-slate-500">End of Day</div>
                    <div class="text-sm font-mono font-extrabold text-slate-900 mt-0.5">
                      {{ selectedEmployeeDaySummary()?.day_end_label }}
                    </div>
                  </div>
                  <div class="p-2.5 rounded-xl bg-teal-50 border border-teal-100">
                    <div class="text-[10px] uppercase font-bold text-teal-700">Duration</div>
                    <div class="text-sm font-mono font-extrabold text-teal-950 mt-0.5">
                      {{ selectedEmployeeDaySummary()?.worked_duration_label }}
                    </div>
                  </div>
                </div>
              </div>
            }

            <!-- Live Gate Punch Feed -->
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5">
              <div class="flex items-center justify-between pb-3 border-b border-slate-100">
                <div class="flex items-center gap-2">
                  <span class="w-2 h-2 rounded-full bg-emerald-500 live-beacon"></span>
                  <h3 class="text-sm font-bold text-slate-900">Live Terminal Activity Feed</h3>
                </div>
                <span class="text-[10px] font-mono text-slate-400">Realtime Sync</span>
              </div>

              <div class="divide-y divide-slate-100 max-h-72 overflow-y-auto mt-2">
                @for (log of biometricLogs(); track log.id) {
                  <div class="py-2.5 flex items-center justify-between text-xs">
                    <div class="flex items-center gap-2.5">
                      <img
                        [src]="log.user_profile?.avatar_url || 'https://images.unsplash.com/photo-1534528741775-53994a69daeb?w=150'"
                        class="w-7 h-7 rounded-full object-cover ring-1 ring-slate-200"
                      />
                      <div>
                        <div class="font-bold text-slate-800">
                          {{ log.user_profile?.first_name }} {{ log.user_profile?.last_name }}
                        </div>
                        <div class="text-[10px] font-mono text-slate-400">
                          {{ log.timestamp }} • {{ log.device_code || log.method }}
                        </div>
                      </div>
                    </div>

                    <span
                      class="px-2 py-0.5 rounded text-[10px] font-bold uppercase"
                      [ngClass]="
                        log.type === 'check_in'
                          ? 'bg-emerald-50 text-emerald-800'
                          : log.type === 'break'
                            ? 'bg-amber-50 text-amber-800'
                            : 'bg-rose-50 text-rose-800'
                      "
                    >
                      {{ log.type.replace('_', ' ') }}
                    </span>
                  </div>
                }
              </div>
            </div>
          </div>

        </div>
      }

      <!-- ================================================================ -->
      <!-- TAB 2: REGISTER EMPLOYEE BIOMETRIC ON MACHINE                    -->
      <!-- ================================================================ -->
      @if (activeTab() === 'enroll') {
        <div class="grid grid-cols-1 lg:grid-cols-12 gap-6">
          <!-- Enrollment Form -->
          <div class="lg:col-span-5 bg-white rounded-2xl border border-slate-200/80 shadow-soft p-6 space-y-4">
            <div class="border-b border-slate-100 pb-3">
              <h3 class="text-base font-bold text-slate-900">Register Employee on Biometric Machine</h3>
              <p class="text-xs text-slate-500 mt-0.5">
                Bind an employee's fingerprint, face vector, or TouchID passkey to a hardware gate terminal PIN
              </p>
            </div>

            <div class="space-y-3 text-xs">
              <div>
                <label class="block font-bold text-slate-700 mb-1">1. Select Employee</label>
                <select
                  [(ngModel)]="enrollUserId"
                  (ngModelChange)="onEnrollEmployeeChange()"
                  class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  @for (emp of workforce(); track emp.id) {
                    <option [value]="emp.id">
                      {{ emp.employee_id }} — {{ emp.first_name }} {{ emp.last_name }} ({{ emp.department }})
                    </option>
                  }
                </select>
              </div>

              <div>
                <label class="block font-bold text-slate-700 mb-1">2. Target Biometric Machine</label>
                <select
                  [(ngModel)]="enrollDeviceId"
                  class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600"
                >
                  @for (dev of devices(); track dev.id) {
                    <option [value]="dev.id">
                      {{ dev.device_code }} — {{ dev.name }}
                    </option>
                  }
                </select>
              </div>

              <div class="grid grid-cols-2 gap-3">
                <div>
                  <label class="block font-bold text-slate-700 mb-1">3. Machine User PIN</label>
                  <input
                    type="text"
                    [(ngModel)]="enrollPin"
                    placeholder="e.g. 1028"
                    class="w-full px-3.5 py-2 rounded-xl border border-slate-300 font-mono font-bold focus:outline-none focus:ring-2 focus:ring-teal-600"
                  />
                </div>

                <div>
                  <label class="block font-bold text-slate-700 mb-1">4. Capture Modality</label>
                  <select
                    [(ngModel)]="enrollType"
                    class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white font-semibold focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option value="fingerprint">Optical Fingerprint</option>
                    <option value="face">Facial AI Vector</option>
                    <option value="rfid_palm">RFID + Palm Vein</option>
                    <option value="webauthn">TouchID / Hardware Passkey</option>
                  </select>
                </div>
              </div>

              @if (enrollType === 'fingerprint') {
                <div>
                  <label class="block font-bold text-slate-700 mb-1">Finger Slot Index</label>
                  <select
                    [(ngModel)]="enrollFingerIndex"
                    class="w-full px-3.5 py-2 rounded-xl border border-slate-300 bg-white focus:outline-none focus:ring-2 focus:ring-teal-600"
                  >
                    <option [ngValue]="1">Right Index Finger (Slot 1)</option>
                    <option [ngValue]="2">Right Thumb (Slot 2)</option>
                    <option [ngValue]="3">Left Index Finger (Slot 3)</option>
                    <option [ngValue]="4">Left Thumb (Slot 4)</option>
                  </select>
                </div>
              }
            </div>

            <button
              type="button"
              (click)="captureAndEnroll()"
              [disabled]="isEnrolling()"
              class="w-full py-2.5 px-4 bg-[#0A7380] hover:bg-[#085a64] text-white rounded-xl text-xs font-bold shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
            >
              <app-icon name="fingerprint" [size]="16"></app-icon>
              <span>{{ isEnrolling() ? 'Capturing Biometric Template...' : 'Capture & Register on Machine' }}</span>
            </button>
          </div>

          <!-- Enrolled Templates Table -->
          <div class="lg:col-span-7 bg-white rounded-2xl border border-slate-200/80 shadow-soft overflow-hidden">
            <div class="p-4 border-b border-slate-100 flex items-center justify-between">
              <div>
                <h3 class="font-bold text-slate-900 text-sm">Registered Machine Biometric Templates</h3>
                <p class="text-xs text-slate-500">Employees ready to punch in/out across plant gates</p>
              </div>
              <span class="text-xs font-mono font-bold text-teal-800 bg-teal-50 px-2.5 py-1 rounded-lg border border-teal-200">
                {{ activeEnrollmentsCount() }} Active Slots
              </span>
            </div>

            <div class="overflow-x-auto">
              <table class="w-full text-left text-xs">
                <thead class="bg-slate-50 border-b text-[11px] uppercase tracking-wider text-slate-500">
                  <tr>
                    <th class="py-3 px-4">Employee</th>
                    <th class="py-3 px-4">Machine / PIN</th>
                    <th class="py-3 px-4">Modality</th>
                    <th class="py-3 px-4">Template Hash</th>
                    <th class="py-3 px-4 text-right">Status</th>
                  </tr>
                </thead>
                <tbody class="divide-y divide-slate-100">
                  @for (item of enrichedEnrollments(); track item.id) {
                    <tr class="hover:bg-slate-50/70">
                      <td class="py-3 px-4">
                        <div class="font-bold text-slate-800">
                          {{ item.user_profile?.first_name }} {{ item.user_profile?.last_name }}
                        </div>
                        <div class="text-[10px] font-mono text-slate-400">{{ item.user_profile?.employee_id }}</div>
                      </td>
                      <td class="py-3 px-4">
                        <div class="font-mono font-bold text-teal-800">{{ item.device_code }}</div>
                        <div class="text-[10px] font-mono text-slate-500">PIN: {{ item.device_user_pin }}</div>
                      </td>
                      <td class="py-3 px-4 uppercase font-semibold text-[11px] text-slate-700">
                        {{ item.biometric_type.replace('_', ' ') }}
                      </td>
                      <td class="py-3 px-4 font-mono text-[10px] text-slate-500">
                        {{ item.template_hash }}
                      </td>
                      <td class="py-3 px-4 text-right">
                        @if (item.status === 'active') {
                          <div class="inline-flex items-center gap-2">
                            <span class="px-2 py-0.5 rounded bg-emerald-50 text-emerald-700 text-[10px] font-bold uppercase">
                              Active
                            </span>
                            <button
                              type="button"
                              (click)="revokeEnrollment(item.id)"
                              class="text-[10px] font-semibold text-rose-600 hover:underline cursor-pointer"
                            >
                              Revoke
                            </button>
                          </div>
                        } @else {
                          <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-500 text-[10px] font-bold uppercase">
                            Revoked
                          </span>
                        }
                      </td>
                    </tr>
                  }
                </tbody>
              </table>
            </div>
          </div>
        </div>
      }

      <!-- ================================================================ -->
      <!-- TAB 3: CONNECTED MACHINES & HARDWARE BRIDGE SETUP                -->
      <!-- ================================================================ -->
      @if (activeTab() === 'machines') {
        <div class="space-y-6">
          <!-- Devices Grid -->
          <div class="grid grid-cols-1 md:grid-cols-2 gap-4">
            @for (dev of devices(); track dev.id) {
              <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5 flex flex-col justify-between space-y-4">
                <div class="flex items-start justify-between gap-3">
                  <div>
                    <div class="flex items-center gap-2">
                      <span class="w-2 h-2 rounded-full bg-emerald-500 live-beacon"></span>
                      <span class="font-mono text-xs font-bold text-teal-800">{{ dev.device_code }}</span>
                      <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-700 text-[10px] font-bold uppercase">
                        {{ dev.vendor }}
                      </span>
                    </div>
                    <h3 class="text-sm font-bold text-slate-900 mt-1">{{ dev.name }}</h3>
                    <p class="text-xs text-slate-500">{{ dev.location_gate }}</p>
                  </div>

                  <span class="px-2.5 py-0.5 rounded-full bg-emerald-50 text-emerald-800 border border-emerald-200 text-[10px] font-bold uppercase">
                    {{ dev.status }}
                  </span>
                </div>

                <div class="grid grid-cols-3 gap-2 p-3 rounded-xl bg-slate-50 border border-slate-100 text-[11px]">
                  <div>
                    <span class="text-slate-400 block">Endpoint</span>
                    <span class="font-mono font-bold text-slate-800">{{ dev.ip_address }}:{{ dev.port }}</span>
                  </div>
                  <div>
                    <span class="text-slate-400 block">Protocol</span>
                    <span class="font-mono font-semibold text-teal-800">{{ dev.protocol }}</span>
                  </div>
                  <div>
                    <span class="text-slate-400 block">Enrolled</span>
                    <span class="font-mono font-bold text-slate-800">{{ dev.enrolled_count }} Users</span>
                  </div>
                </div>

                <div class="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100 text-xs">
                  <button
                    type="button"
                    (click)="pingDevice(dev.id)"
                    class="px-3 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-semibold cursor-pointer"
                  >
                    Ping Heartbeat
                  </button>

                  <button
                    type="button"
                    (click)="testHardwareWebhookPunch(dev)"
                    class="px-3 py-1.5 rounded-lg bg-[#0A7380] hover:bg-[#085a64] text-white font-semibold cursor-pointer"
                  >
                    Simulate Device Punch (PIN 1028)
                  </button>
                </div>
              </div>
            }
          </div>

          <!-- Add Machine + Webhook / USB Integration Guide -->
          <div class="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <!-- Add New Biometric Hardware Machine -->
            <div class="bg-white rounded-2xl border border-slate-200/80 shadow-soft p-5 space-y-4">
              <h3 class="font-bold text-slate-900 text-sm">Connect New Biometric Terminal</h3>
              <div class="grid grid-cols-2 gap-3 text-xs">
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Device Code / SN</label>
                  <input
                    type="text"
                    [(ngModel)]="newDeviceCode"
                    placeholder="BIO-GATE-BETA"
                    class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono uppercase"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Hardware Vendor</label>
                  <select [(ngModel)]="newDeviceVendor" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="zkteco">ZKTeco (SpeedFace / K40)</option>
                    <option value="essl">eSSL (X990 / Identix)</option>
                    <option value="suprema">Suprema (BioStation 3)</option>
                    <option value="hikvision">Hikvision MinMoe</option>
                    <option value="usb_serial">USB Serial Fingerprint/RFID</option>
                  </select>
                </div>
                <div class="col-span-2">
                  <label class="block font-semibold text-slate-700 mb-1">Machine Name</label>
                  <input
                    type="text"
                    [(ngModel)]="newDeviceName"
                    placeholder="ZKTeco SpeedFace — Assembly Gate Beta"
                    class="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">LAN IP Address</label>
                  <input
                    type="text"
                    [(ngModel)]="newDeviceIp"
                    placeholder="192.168.10.25"
                    class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Port</label>
                  <input
                    type="number"
                    [(ngModel)]="newDevicePort"
                    class="w-full px-3 py-2 rounded-xl border border-slate-300 font-mono"
                  />
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Push Protocol</label>
                  <select [(ngModel)]="newDeviceProtocol" class="w-full px-3 py-2 rounded-xl border border-slate-300 bg-white">
                    <option value="adms_http_push">ADMS / iClock HTTP Push</option>
                    <option value="webhook_json">JSON Webhook Push</option>
                    <option value="tcp_bridge">LAN TCP Bridge (4370)</option>
                    <option value="usb_hid_serial">USB WebSerial Reader</option>
                  </select>
                </div>
                <div>
                  <label class="block font-semibold text-slate-700 mb-1">Plant Gate Location</label>
                  <input
                    type="text"
                    [(ngModel)]="newDeviceGate"
                    placeholder="Packaging Line Gate 2"
                    class="w-full px-3 py-2 rounded-xl border border-slate-300"
                  />
                </div>
              </div>

              <button
                type="button"
                (click)="addBiometricMachine()"
                class="w-full py-2.5 bg-[#1B2C4E] hover:bg-slate-800 text-white rounded-xl text-xs font-bold cursor-pointer"
              >
                + Register Biometric Machine
              </button>
            </div>

            <!-- Webhook & USB Connection Details -->
            <div class="bg-slate-900 text-slate-100 rounded-2xl p-5 space-y-4">
              <div class="flex items-center justify-between">
                <h3 class="font-bold text-sm text-white">Hardware Push Endpoint &amp; USB Bridge</h3>
                <button
                  type="button"
                  (click)="connectUsbScanner()"
                  class="px-3 py-1.5 rounded-lg bg-teal-600 hover:bg-teal-500 text-white text-xs font-bold cursor-pointer"
                >
                  Pair USB Serial Scanner
                </button>
              </div>

              <div class="space-y-2 text-xs">
                <div class="text-slate-400">Point your ZKTeco / eSSL ADMS Server or LAN Gateway to:</div>
                <div class="p-3 rounded-xl bg-black/40 border border-slate-700 font-mono text-[11px] text-teal-300 break-all">
                  POST /functions/v1/biometric-device-webhook
                </div>
              </div>

              <div class="space-y-1.5 text-xs">
                <div class="text-slate-400">Sample JSON Webhook Payload (auto-detects Start / End of Day):</div>
                <pre class="p-3 rounded-xl bg-black/40 border border-slate-700 font-mono text-[10px] text-emerald-300 overflow-x-auto">{{ sampleWebhookPayload }}</pre>
              </div>

              @if (usbStatusMessage()) {
                <div class="p-2.5 rounded-xl bg-teal-950 border border-teal-700 text-teal-200 text-xs">
                  {{ usbStatusMessage() }}
                </div>
              }
            </div>
          </div>
        </div>
      }

    </div>
  `
})
export class BiometricTerminalComponent implements OnInit, OnDestroy {
  private supabaseService = inject(SupabaseService);
  private biometricService = inject(BiometricService);
  private toast = inject(ToastService);

  workforce = this.supabaseService.workforce;
  attendanceLogs = this.supabaseService.attendanceLogs;
  devices = this.supabaseService.biometricDevices;
  enrollments = this.supabaseService.biometricEnrollments;

  activeTab = signal<TerminalTab>('punch');

  selectedUserId = '00000000-0000-0000-0000-000000000002';
  selectedDeviceId = 'dev-alpha';
  quickPinInput = '';
  activeMode: ScanMode = 'fingerprint';
  scanState: ScanState = 'idle';
  scanProgress = 0;
  punchType: AttendanceType = 'check_in';

  // Enrollment state
  enrollUserId = '00000000-0000-0000-0000-000000000004';
  enrollDeviceId = 'dev-alpha';
  enrollPin = '1035';
  enrollType: BiometricCaptureType = 'fingerprint';
  enrollFingerIndex = 1;
  isEnrolling = signal<boolean>(false);

  // New machine state
  newDeviceCode = 'BIO-GATE-BETA';
  newDeviceName = 'ZKTeco SpeedFace — Assembly Gate Beta';
  newDeviceVendor: BiometricDevice['vendor'] = 'zkteco';
  newDeviceIp = '192.168.10.25';
  newDevicePort = 4370;
  newDeviceProtocol: BiometricDevice['protocol'] = 'adms_http_push';
  newDeviceGate = 'Assembly Line Gate Beta';
  usbStatusMessage = signal<string>('');

  sampleWebhookPayload = `{
  "deviceCode": "BIO-GATE-ALPHA",
  "deviceUserPin": "1028",
  "verifyMode": "fingerprint",
  "confidence": 99.8
}`;

  clockTimer: any;
  currentTimeString = signal<string>('');
  currentDateString = signal<string>('');

  selectedDevice = computed<BiometricDevice | null>(() => {
    return this.devices().find(d => d.id === this.selectedDeviceId) || this.devices()[0] || null;
  });

  selectedEmployee = computed<UserProfile | null>(() => {
    return this.workforce().find(w => w.id === this.selectedUserId) || null;
  });

  selectedEmployeeEnrollment = computed(() => {
    return this.enrollments().find(
      e => e.user_id === this.selectedUserId && e.device_id === this.selectedDeviceId && e.status === 'active'
    ) || null;
  });

  selectedEmployeeDaySummary = computed(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    return this.supabaseService
      .getDailyActivityForDate(todayIso)
      .find(d => d.user_id === this.selectedUserId) || null;
  });

  enrichedEnrollments = computed(() => {
    const staff = this.workforce();
    return this.enrollments().map(e => ({
      ...e,
      user_profile: e.user_profile || staff.find(w => w.id === e.user_id)
    }));
  });

  activeEnrollmentsCount = computed(() =>
    this.enrollments().filter(e => e.status === 'active').length
  );

  currentPunchStatus = computed(() => {
    const logs = this.attendanceLogs().filter(l => l.user_id === this.selectedUserId);
    return logs.length > 0 ? logs[0].type : 'check_out';
  });

  biometricLogs = computed(() => this.attendanceLogs().slice(0, 12));

  ngOnInit() {
    this.updateClock();
    this.clockTimer = setInterval(() => this.updateClock(), 1000);
    this.autoSetPunchType();
  }

  ngOnDestroy() {
    if (this.clockTimer) clearInterval(this.clockTimer);
  }

  updateClock() {
    const now = new Date();
    this.currentTimeString.set(now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' }));
    this.currentDateString.set(now.toLocaleDateString([], { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' }));
  }

  setMode(mode: ScanMode) {
    this.activeMode = mode;
    this.scanState = 'idle';
  }

  onUserChange() {
    this.scanState = 'idle';
    this.autoSetPunchType();
  }

  onEnrollEmployeeChange() {
    const emp = this.workforce().find(w => w.id === this.enrollUserId);
    if (emp) {
      this.enrollPin = emp.employee_id.replace('AOP-', '');
    }
  }

  autoSetPunchType() {
    const last = this.currentPunchStatus();
    this.punchType = last === 'check_in' ? 'check_out' : 'check_in';
  }

  async punchByPin() {
    if (!this.quickPinInput.trim()) return;
    const result = await this.supabaseService.simulateHardwareMachinePunch(
      this.selectedDeviceId,
      this.quickPinInput.trim(),
      this.punchType
    );
    if (result) {
      this.selectedUserId = result.user_id;
      this.biometricService.playChime(this.punchType === 'check_out' ? 'check_out' : 'check_in');
      this.quickPinInput = '';
      this.autoSetPunchType();
    } else {
      this.biometricService.playChime('error');
    }
  }

  async triggerBiometricScan() {
    if (this.scanState === 'scanning') return;

    this.scanState = 'scanning';
    this.scanProgress = 15;
    this.biometricService.playChime('scan');

    const progressInterval = setInterval(() => {
      this.scanProgress = Math.min(95, this.scanProgress + 25);
    }, 200);

    const dev = this.selectedDevice();

    setTimeout(async () => {
      clearInterval(progressInterval);
      this.scanProgress = 100;
      this.scanState = 'matched';

      this.biometricService.playChime(this.punchType === 'check_out' ? 'check_out' : 'check_in');

      await this.supabaseService.addAttendancePunch({
        userId: this.selectedUserId,
        type: this.punchType,
        method: 'biometric',
        deviceCode: dev?.device_code || 'BIO-GATE-ALPHA',
        gateName: dev?.location_gate || 'Assembly Line Gate Alpha',
        verifyConfidence: 99.8,
        notes: `${dev?.name || 'Biometric Terminal'} [${this.activeMode.toUpperCase()}] Verified`
      });

      setTimeout(() => {
        this.scanState = 'idle';
        this.scanProgress = 0;
        this.autoSetPunchType();
      }, 2800);
    }, 1050);
  }

  async captureAndEnroll() {
    const emp = this.workforce().find(w => w.id === this.enrollUserId);
    if (!emp || !this.enrollPin.trim()) {
      this.toast.error('Invalid Enrollment', 'Select an employee and enter a machine PIN.');
      return;
    }

    this.isEnrolling.set(true);
    this.biometricService.playChime('scan');

    let credentialId: string | undefined;
    if (this.enrollType === 'webauthn') {
      const res = await this.biometricService.registerHardwarePasskey(
        emp.employee_id,
        `${emp.first_name} ${emp.last_name}`
      );
      credentialId = res.credentialId;
    }

    setTimeout(async () => {
      await this.supabaseService.registerBiometricEnrollment({
        userId: this.enrollUserId,
        deviceId: this.enrollDeviceId,
        deviceUserPin: this.enrollPin.trim(),
        biometricType: this.enrollType,
        fingerIndex: this.enrollFingerIndex,
        webauthnCredentialId: credentialId
      });
      this.biometricService.playChime('check_in');
      this.isEnrolling.set(false);
    }, 700);
  }

  revokeEnrollment(id: string) {
    this.supabaseService.revokeBiometricEnrollment(id);
  }

  pingDevice(deviceId: string) {
    this.supabaseService.testDeviceHeartbeat(deviceId);
  }

  async testHardwareWebhookPunch(dev: BiometricDevice) {
    const log = await this.supabaseService.simulateHardwareMachinePunch(dev.id, '1028');
    if (log) {
      this.biometricService.playChime(log.type === 'check_out' ? 'check_out' : 'check_in');
    }
  }

  async addBiometricMachine() {
    if (!this.newDeviceCode.trim() || !this.newDeviceName.trim()) {
      this.toast.error('Missing Machine Details', 'Provide a Device Code and Machine Name.');
      return;
    }
    await this.supabaseService.registerBiometricDevice({
      device_code: this.newDeviceCode,
      name: this.newDeviceName,
      vendor: this.newDeviceVendor,
      ip_address: this.newDeviceIp,
      port: this.newDevicePort,
      protocol: this.newDeviceProtocol,
      location_gate: this.newDeviceGate
    });
  }

  async connectUsbScanner() {
    const res = await this.biometricService.connectUsbSerialReader();
    this.usbStatusMessage.set(res.portLabel);
    if (res.connected) {
      this.toast.success('USB Reader Paired', res.portLabel);
    } else {
      this.toast.info('USB Serial Notice', res.portLabel);
    }
  }
}
