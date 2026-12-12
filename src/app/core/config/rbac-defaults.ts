import {
  FeatureFlagDefinition,
  FeatureKey,
  RoleDefinition,
  RoleFeatureMatrix,
  UserRole
} from '../models/workforce.model';

export const ENTERPRISE_ROLES: RoleDefinition[] = [
  {
    slug: 'super_admin',
    displayName: 'Super Admin',
    shortLabel: 'Super Admin',
    description: 'Plant Director & Tenant Root. Full governance over RBAC matrix, feature flags, payroll, and database security.',
    hierarchyLevel: 100,
    badgeClass: 'bg-purple-100 text-purple-800 border-purple-200',
    defaultLandingRoute: '/dashboard'
  },
  {
    slug: 'admin',
    displayName: 'System Admin',
    shortLabel: 'Admin',
    description: 'IT & Operations Administrator. Manages feature toggles, biometric terminals, Supabase RLS, and workforce access.',
    hierarchyLevel: 90,
    badgeClass: 'bg-indigo-100 text-indigo-800 border-indigo-200',
    defaultLandingRoute: '/dashboard'
  },
  {
    slug: 'hr_manager',
    displayName: 'HR Manager',
    shortLabel: 'HR Manager',
    description: 'Corporate HR Leadership. Full lifecycle onboarding, employee dossiers, leave approvals, appraisals, and compliance.',
    hierarchyLevel: 80,
    badgeClass: 'bg-teal-100 text-teal-800 border-teal-200',
    defaultLandingRoute: '/dashboard'
  },
  {
    slug: 'payroll_officer',
    displayName: 'Payroll Officer',
    shortLabel: 'Payroll',
    description: 'Finance & Disbursement Specialist. Manages monthly payroll runs, shift allowances, bank ledgers, and payslips.',
    hierarchyLevel: 70,
    badgeClass: 'bg-emerald-100 text-emerald-800 border-emerald-200',
    defaultLandingRoute: '/payroll'
  },
  {
    slug: 'supervisor',
    displayName: 'Shift Supervisor',
    shortLabel: 'Supervisor',
    description: 'Plant Floor Shift Lead. Approves shift leaves, applies attendance overrides, broadcasts floor notices, and reviews KPIs.',
    hierarchyLevel: 60,
    badgeClass: 'bg-amber-100 text-amber-800 border-amber-200',
    defaultLandingRoute: '/dashboard'
  },
  {
    slug: 'safety_officer',
    displayName: 'Safety & EHS Officer',
    shortLabel: 'Safety EHS',
    description: 'Environmental Health & Safety Lead. Oversees compliance SOPs, floor attendance headcounts, and safety broadcasts.',
    hierarchyLevel: 55,
    badgeClass: 'bg-sky-100 text-sky-800 border-sky-200',
    defaultLandingRoute: '/policies'
  },
  {
    slug: 'operator',
    displayName: 'Plant Operator',
    shortLabel: 'Operator',
    description: 'Line & Manufacturing Staff. Self-service access to individual profile, biometric gate punch, own leaves, and SOPs.',
    hierarchyLevel: 20,
    badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
    defaultLandingRoute: '/profile'
  }
];

export const DEFAULT_FEATURE_FLAGS: FeatureFlagDefinition[] = [
  // Modules
  {
    key: 'module.dashboard',
    name: 'Operational Dashboard',
    description: 'Executive metrics, realtime floor feed, leave queue, and quick action panel.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.profile',
    name: 'Individual Employee Dossier',
    description: 'Confidential individual personnel profile, contact updates, and personal attendance.',
    category: 'modules',
    isGloballyEnabled: true,
    isCoreSafety: true
  },
  {
    key: 'module.directory',
    name: 'Workforce Directory',
    description: 'Searchable company-wide employee roster filtered by department and shift.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.leaves',
    name: 'Leave Management',
    description: 'Leave request submission, absence calendar, and approval workflow.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.payroll',
    name: 'Payroll & Disbursement',
    description: 'Monthly salary breakdown, shift allowances, deductions, and disbursement register.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.attendance',
    name: 'Daily Activity & Attendance',
    description: 'Live shift check-in/out logs across biometric, RFID, QR, and manual gates.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.biometric',
    name: 'Biometric Gate Terminal',
    description: 'TouchID fingerprint scanner and facial AI recognition kiosk for plant entry/exit.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.performance',
    name: 'Performance & Reviews',
    description: 'Line efficiency metrics, Six Sigma quality pass rates, and quarterly appraisals.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.policies',
    name: 'Company Policy & SOPs',
    description: 'ISO 45001, OSHA compliance standards, lockout/tagout, and shift handover SOPs.',
    category: 'modules',
    isGloballyEnabled: true
  },
  {
    key: 'module.settings',
    name: 'Admin Control Center',
    description: 'Role permissions, feature toggle matrix, Supabase credentials, and audit logs.',
    category: 'modules',
    isGloballyEnabled: true,
    isCoreSafety: true
  },
  // Workforce Actions
  {
    key: 'action.employee_onboard',
    name: 'Onboard New Employee',
    description: 'Create new employee accounts, assign shifts, and register direct deposit info.',
    category: 'workforce',
    isGloballyEnabled: true
  },
  {
    key: 'action.employee_edit_any',
    name: 'Inspect & Edit Other Dossiers',
    description: 'Switch between and edit any employee’s individual personnel dossier.',
    category: 'workforce',
    isGloballyEnabled: true
  },
  {
    key: 'action.performance_conduct',
    name: 'Conduct Shift Appraisals',
    description: 'Score efficiency/safety metrics and publish quarterly performance reviews.',
    category: 'workforce',
    isGloballyEnabled: true
  },
  // Operations Actions
  {
    key: 'action.biometric_punch',
    name: 'Execute Biometric Check-In / Out',
    description: 'Allow users to submit fingerprint or facial recognition attendance punches.',
    category: 'operations',
    isGloballyEnabled: true
  },
  {
    key: 'action.leave_approve_reject',
    name: 'Approve / Reject Leave Requests',
    description: 'Authorize or decline pending annual, sick, casual, and shift-swap requests.',
    category: 'operations',
    isGloballyEnabled: true
  },
  {
    key: 'action.attendance_override',
    name: 'Manual Attendance Override',
    description: 'Submit signed supervisor overrides for missed badges or gate offline events.',
    category: 'operations',
    isGloballyEnabled: true
  },
  {
    key: 'action.broadcast_announcement',
    name: 'Plant-Wide Broadcasts',
    description: 'Dispatch high-priority safety or shift announcements to connected portals.',
    category: 'operations',
    isGloballyEnabled: true
  },
  // Finance Actions
  {
    key: 'action.view_all_bank_details',
    name: 'View Workforce Bank Ledgers',
    description: 'Unmask account numbers and IFSC/SWIFT routing codes across personnel.',
    category: 'finance',
    isGloballyEnabled: true
  },
  {
    key: 'action.payroll_process',
    name: 'Process Monthly Payroll Batch',
    description: 'Advance payroll cycles, calculate net payouts, and trigger disbursements.',
    category: 'finance',
    isGloballyEnabled: true
  },
  // Governance Actions
  {
    key: 'action.manage_feature_toggles',
    name: 'Manage Feature Toggles & RBAC',
    description: 'Modify global feature kill-switches and per-role permission toggles.',
    category: 'governance',
    isGloballyEnabled: true,
    isCoreSafety: true
  },
  {
    key: 'action.manage_supabase_config',
    name: 'Configure Supabase Backend',
    description: 'Edit database connection credentials, RLS references, and Edge Functions.',
    category: 'governance',
    isGloballyEnabled: true,
    isCoreSafety: true
  }
];

function buildRolePermissions(enabledKeys: FeatureKey[]): Record<FeatureKey, boolean> {
  const set = new Set<FeatureKey>(enabledKeys);
  const record = {} as Record<FeatureKey, boolean>;
  for (const flag of DEFAULT_FEATURE_FLAGS) {
    record[flag.key] = set.has(flag.key);
  }
  return record;
}

const ALL_FEATURE_KEYS: FeatureKey[] = DEFAULT_FEATURE_FLAGS.map(f => f.key);

export const DEFAULT_ROLE_MATRIX: RoleFeatureMatrix = {
  super_admin: buildRolePermissions(ALL_FEATURE_KEYS),
  admin: buildRolePermissions(ALL_FEATURE_KEYS),
  hr_manager: buildRolePermissions([
    'module.dashboard',
    'module.profile',
    'module.directory',
    'module.leaves',
    'module.payroll',
    'module.attendance',
    'module.biometric',
    'module.performance',
    'module.policies',
    'action.employee_onboard',
    'action.employee_edit_any',
    'action.view_all_bank_details',
    'action.leave_approve_reject',
    'action.attendance_override',
    'action.payroll_process',
    'action.performance_conduct',
    'action.broadcast_announcement',
    'action.biometric_punch'
  ]),
  payroll_officer: buildRolePermissions([
    'module.dashboard',
    'module.profile',
    'module.directory',
    'module.payroll',
    'module.attendance',
    'module.policies',
    'action.view_all_bank_details',
    'action.payroll_process',
    'action.biometric_punch'
  ]),
  supervisor: buildRolePermissions([
    'module.dashboard',
    'module.profile',
    'module.directory',
    'module.leaves',
    'module.attendance',
    'module.biometric',
    'module.performance',
    'module.policies',
    'action.employee_edit_any',
    'action.leave_approve_reject',
    'action.attendance_override',
    'action.performance_conduct',
    'action.broadcast_announcement',
    'action.biometric_punch'
  ]),
  safety_officer: buildRolePermissions([
    'module.dashboard',
    'module.profile',
    'module.directory',
    'module.attendance',
    'module.biometric',
    'module.policies',
    'action.broadcast_announcement',
    'action.biometric_punch'
  ]),
  operator: buildRolePermissions([
    'module.profile',
    'module.leaves',
    'module.payroll',
    'module.attendance',
    'module.biometric',
    'module.performance',
    'module.policies',
    'action.biometric_punch'
  ])
};

export function cloneDefaultMatrix(): RoleFeatureMatrix {
  const copy = {} as RoleFeatureMatrix;
  for (const role of Object.keys(DEFAULT_ROLE_MATRIX) as UserRole[]) {
    copy[role] = { ...DEFAULT_ROLE_MATRIX[role] };
  }
  return copy;
}

export function cloneDefaultFlags(): FeatureFlagDefinition[] {
  return DEFAULT_FEATURE_FLAGS.map(f => ({ ...f }));
}
