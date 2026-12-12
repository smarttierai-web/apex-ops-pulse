-- ==============================================================================
-- APEX OPS-PULSE: MULTI-ROLE RBAC, FEATURE TOGGLES & GOVERNANCE MIGRATION
-- Target: Supabase (PostgreSQL 15+)
-- Version: 2.0.0 (December 2026)
-- ==============================================================================

-- 1. Expand Roles on public.profiles
DO $$
DECLARE
    constraint_name TEXT;
BEGIN
    SELECT conname INTO constraint_name
    FROM pg_constraint
    WHERE conrelid = 'public.profiles'::regclass
      AND contype = 'c'
      AND pg_get_constraintdef(oid) LIKE '%role%';

    IF constraint_name IS NOT NULL THEN
        EXECUTE format('ALTER TABLE public.profiles DROP CONSTRAINT %I', constraint_name);
    END IF;
END $$;

ALTER TABLE public.profiles
    ADD CONSTRAINT profiles_role_check
    CHECK (role IN (
        'super_admin',
        'admin',
        'hr_manager',
        'payroll_officer',
        'supervisor',
        'safety_officer',
        'operator'
    ));

-- 2. Enterprise Roles Catalog Table
CREATE TABLE IF NOT EXISTS public.roles (
    slug TEXT PRIMARY KEY,
    display_name TEXT NOT NULL,
    description TEXT NOT NULL,
    hierarchy_level INT NOT NULL DEFAULT 10,
    is_system_role BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 3. Global Feature Flags Registry
CREATE TABLE IF NOT EXISTS public.feature_flags (
    key TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    description TEXT NOT NULL,
    category TEXT NOT NULL CHECK (category IN ('modules', 'workforce', 'operations', 'finance', 'governance')),
    is_globally_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    is_core_safety BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 4. Role-to-Feature Permission Matrix
CREATE TABLE IF NOT EXISTS public.role_feature_permissions (
    role_slug TEXT NOT NULL REFERENCES public.roles(slug) ON DELETE CASCADE,
    feature_key TEXT NOT NULL REFERENCES public.feature_flags(key) ON DELETE CASCADE,
    is_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    PRIMARY KEY (role_slug, feature_key)
);

-- 5. Governance & Operations Audit Log
CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    actor_name TEXT NOT NULL,
    actor_role TEXT NOT NULL,
    action TEXT NOT NULL,
    target_type TEXT NOT NULL CHECK (target_type IN ('feature_flag', 'role_permission', 'profile', 'leave_request', 'payroll', 'attendance', 'system')),
    target_id TEXT NOT NULL,
    details TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 6. Performance Reviews & Company Policies Tables
CREATE TABLE IF NOT EXISTS public.performance_reviews (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reviewer_name TEXT NOT NULL,
    review_period TEXT NOT NULL,
    efficiency_rating NUMERIC(5, 2) NOT NULL DEFAULT 95.0,
    safety_score NUMERIC(5, 2) NOT NULL DEFAULT 100.0,
    quality_accuracy NUMERIC(5, 2) NOT NULL DEFAULT 98.0,
    overall_score NUMERIC(3, 2) NOT NULL DEFAULT 4.5,
    grade TEXT NOT NULL CHECK (grade IN ('A+', 'A', 'B+', 'B', 'Needs Improvement')),
    comments TEXT NOT NULL,
    goals JSONB NOT NULL DEFAULT '[]'::jsonb,
    reviewed_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

CREATE TABLE IF NOT EXISTS public.company_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code TEXT UNIQUE NOT NULL,
    title TEXT NOT NULL,
    description TEXT NOT NULL,
    tags TEXT[] NOT NULL DEFAULT '{}',
    last_revised DATE NOT NULL DEFAULT CURRENT_DATE,
    updated_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL
);

CREATE INDEX IF NOT EXISTS idx_role_perm_role ON public.role_feature_permissions(role_slug);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created ON public.audit_logs(created_at DESC);

-- ==============================================================================
-- 7. UPDATE ROLE & FEATURE-AWARE SECURITY HELPER FUNCTIONS
-- ==============================================================================

CREATE OR REPLACE FUNCTION public.is_role_in(p_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles
    WHERE id = auth.uid()
      AND role = ANY(p_roles)
  );
$$;

CREATE OR REPLACE FUNCTION public.is_admin_or_hr()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT public.is_role_in(ARRAY['super_admin', 'admin', 'hr_manager']);
$$;

CREATE OR REPLACE FUNCTION public.is_supervisor()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT public.is_role_in(ARRAY['super_admin', 'admin', 'hr_manager', 'supervisor']);
$$;

CREATE OR REPLACE FUNCTION public.is_toggle_admin()
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT public.is_role_in(ARRAY['super_admin', 'admin']);
$$;

-- Evaluate whether the authenticated user has access to a given feature key
-- Checks BOTH global kill-switch AND role-specific permission!
CREATE OR REPLACE FUNCTION public.has_feature_access(p_feature_key TEXT)
RETURNS BOOLEAN
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT COALESCE(
    (
      SELECT (ff.is_globally_enabled AND rfp.is_enabled)
      FROM public.profiles p
      JOIN public.role_feature_permissions rfp
        ON rfp.role_slug = p.role
       AND rfp.feature_key = p_feature_key
      JOIN public.feature_flags ff
        ON ff.key = rfp.feature_key
      WHERE p.id = auth.uid()
      LIMIT 1
    ),
    FALSE
  );
$$;

-- Return resolved feature map for current user
CREATE OR REPLACE FUNCTION public.get_effective_features()
RETURNS JSONB
LANGUAGE sql
SECURITY DEFINER
STABLE
AS $$
  SELECT COALESCE(
    jsonb_object_agg(
      ff.key,
      (ff.is_globally_enabled AND COALESCE(rfp.is_enabled, FALSE))
    ),
    '{}'::jsonb
  )
  FROM public.feature_flags ff
  LEFT JOIN public.profiles p ON p.id = auth.uid()
  LEFT JOIN public.role_feature_permissions rfp
    ON rfp.role_slug = p.role
   AND rfp.feature_key = ff.key;
$$;

-- Admin RPC: Toggle role feature permission + write audit log
CREATE OR REPLACE FUNCTION public.toggle_role_feature(
    p_role TEXT,
    p_feature_key TEXT,
    p_enabled BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_role TEXT;
BEGIN
    IF NOT (public.is_toggle_admin() OR public.has_feature_access('action.manage_feature_toggles')) THEN
        RAISE EXCEPTION 'Forbidden: Missing action.manage_feature_toggles permission';
    END IF;

    SELECT first_name || ' ' || last_name, role
    INTO v_actor_name, v_actor_role
    FROM public.profiles
    WHERE id = auth.uid();

    INSERT INTO public.role_feature_permissions (role_slug, feature_key, is_enabled, updated_by, updated_at)
    VALUES (p_role, p_feature_key, p_enabled, auth.uid(), NOW())
    ON CONFLICT (role_slug, feature_key)
    DO UPDATE SET
        is_enabled = EXCLUDED.is_enabled,
        updated_by = auth.uid(),
        updated_at = NOW();

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (
        auth.uid(),
        COALESCE(v_actor_name, 'System Admin'),
        COALESCE(v_actor_role, 'admin'),
        CASE WHEN p_enabled THEN 'ROLE_FEATURE_ENABLED' ELSE 'ROLE_FEATURE_DISABLED' END,
        'role_permission',
        p_role || ':' || p_feature_key,
        format('Set feature [%s] to %s for role [%s]', p_feature_key, p_enabled, p_role)
    );
END;
$$;

-- Admin RPC: Toggle global kill-switch + write audit log
CREATE OR REPLACE FUNCTION public.toggle_global_feature(
    p_feature_key TEXT,
    p_enabled BOOLEAN
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
    v_actor_name TEXT;
    v_actor_role TEXT;
    v_is_core BOOLEAN;
BEGIN
    IF NOT (public.is_toggle_admin() OR public.has_feature_access('action.manage_feature_toggles')) THEN
        RAISE EXCEPTION 'Forbidden: Missing action.manage_feature_toggles permission';
    END IF;

    SELECT is_core_safety INTO v_is_core FROM public.feature_flags WHERE key = p_feature_key;
    IF v_is_core AND NOT p_enabled THEN
        RAISE EXCEPTION 'Protected safety feature [%] cannot be globally disabled.', p_feature_key;
    END IF;

    SELECT first_name || ' ' || last_name, role
    INTO v_actor_name, v_actor_role
    FROM public.profiles
    WHERE id = auth.uid();

    UPDATE public.feature_flags
    SET is_globally_enabled = p_enabled,
        updated_by = auth.uid(),
        updated_at = NOW()
    WHERE key = p_feature_key;

    INSERT INTO public.audit_logs (actor_id, actor_name, actor_role, action, target_type, target_id, details)
    VALUES (
        auth.uid(),
        COALESCE(v_actor_name, 'System Admin'),
        COALESCE(v_actor_role, 'admin'),
        CASE WHEN p_enabled THEN 'GLOBAL_FLAG_ENABLED' ELSE 'GLOBAL_FLAG_DISABLED' END,
        'feature_flag',
        p_feature_key,
        format('Set global feature flag [%s] to %s', p_feature_key, p_enabled)
    );
END;
$$;

-- ==============================================================================
-- 8. ROW LEVEL SECURITY POLICIES FOR NEW TABLES & FEATURE-AWARE FINANCE ACCESS
-- ==============================================================================
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.feature_flags ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_feature_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.performance_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_policies ENABLE ROW LEVEL SECURITY;

-- Roles, Feature Flags, and Permissions: authenticated users read, toggle admins manage
CREATE POLICY "Authenticated users read roles"
    ON public.roles FOR SELECT TO authenticated USING (true);

CREATE POLICY "Toggle admins manage roles"
    ON public.roles FOR ALL TO authenticated
    USING (public.is_toggle_admin())
    WITH CHECK (public.is_toggle_admin());

CREATE POLICY "Authenticated users read feature flags"
    ON public.feature_flags FOR SELECT TO authenticated USING (true);

CREATE POLICY "Toggle admins manage feature flags"
    ON public.feature_flags FOR ALL TO authenticated
    USING (public.is_toggle_admin() OR public.has_feature_access('action.manage_feature_toggles'))
    WITH CHECK (public.is_toggle_admin() OR public.has_feature_access('action.manage_feature_toggles'));

CREATE POLICY "Authenticated users read role permissions"
    ON public.role_feature_permissions FOR SELECT TO authenticated USING (true);

CREATE POLICY "Toggle admins manage role permissions"
    ON public.role_feature_permissions FOR ALL TO authenticated
    USING (public.is_toggle_admin() OR public.has_feature_access('action.manage_feature_toggles'))
    WITH CHECK (public.is_toggle_admin() OR public.has_feature_access('action.manage_feature_toggles'));

-- Audit Logs: admins, HR, and toggle managers read; system functions insert
CREATE POLICY "Admins and HR view audit logs"
    ON public.audit_logs FOR SELECT TO authenticated
    USING (public.is_admin_or_hr());

CREATE POLICY "Authenticated users insert own audit events"
    ON public.audit_logs FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = actor_id OR public.is_toggle_admin());

-- Feature-aware extensions for Payroll Officers & Safety Officers
CREATE POLICY "Payroll officers view bank details when feature enabled"
    ON public.bank_details FOR SELECT TO authenticated
    USING (public.has_feature_access('action.view_all_bank_details'));

CREATE POLICY "Payroll officers manage payroll when feature enabled"
    ON public.payroll_records FOR ALL TO authenticated
    USING (public.has_feature_access('action.payroll_process'))
    WITH CHECK (public.has_feature_access('action.payroll_process'));

-- Performance reviews
CREATE POLICY "Users view own performance or reviewers view all"
    ON public.performance_reviews FOR SELECT TO authenticated
    USING (auth.uid() = user_id OR public.is_supervisor() OR public.has_feature_access('action.performance_conduct'));

CREATE POLICY "Authorized appraisers insert reviews"
    ON public.performance_reviews FOR INSERT TO authenticated
    WITH CHECK (public.has_feature_access('action.performance_conduct'));

-- Company policies
CREATE POLICY "Everyone reads company policies"
    ON public.company_policies FOR SELECT TO authenticated USING (true);

CREATE POLICY "Safety & HR manage company policies"
    ON public.company_policies FOR ALL TO authenticated
    USING (public.is_role_in(ARRAY['super_admin', 'admin', 'hr_manager', 'safety_officer']))
    WITH CHECK (public.is_role_in(ARRAY['super_admin', 'admin', 'hr_manager', 'safety_officer']));

-- ==============================================================================
-- 9. ENABLE REALTIME FOR LIVE FEATURE TOGGLE SYNC
-- ==============================================================================
ALTER PUBLICATION supabase_realtime ADD TABLE public.feature_flags;
ALTER PUBLICATION supabase_realtime ADD TABLE public.role_feature_permissions;
ALTER PUBLICATION supabase_realtime ADD TABLE public.audit_logs;

-- ==============================================================================
-- 10. SEED ROLES, FEATURE FLAGS & DEFAULT ROLE MATRIX
-- ==============================================================================
INSERT INTO public.roles (slug, display_name, description, hierarchy_level, is_system_role)
VALUES
    ('super_admin', 'Super Admin', 'Plant Director & Tenant Root with full governance over RBAC, feature flags, payroll, and audit.', 100, TRUE),
    ('admin', 'System Admin', 'IT & Operations Administrator managing feature toggles, biometric terminals, and Supabase RLS.', 90, TRUE),
    ('hr_manager', 'HR Manager', 'Corporate HR Leadership managing onboarding, dossiers, leave approvals, and performance.', 80, TRUE),
    ('payroll_officer', 'Payroll Officer', 'Finance specialist managing monthly payroll runs, bank ledgers, and disbursements.', 70, TRUE),
    ('supervisor', 'Shift Supervisor', 'Plant floor shift lead managing team attendance overrides, leave sign-offs, and KPIs.', 60, TRUE),
    ('safety_officer', 'Safety & EHS Officer', 'Compliance lead managing SOPs, floor attendance headcounts, and safety broadcasts.', 55, TRUE),
    ('operator', 'Plant Operator', 'Manufacturing floor staff with self-service profile, biometric gate punch, and personal requests.', 20, TRUE)
ON CONFLICT (slug) DO UPDATE SET
    display_name = EXCLUDED.display_name,
    description = EXCLUDED.description,
    hierarchy_level = EXCLUDED.hierarchy_level;

INSERT INTO public.feature_flags (key, name, description, category, is_globally_enabled, is_core_safety)
VALUES
    ('module.dashboard', 'Operational Dashboard', 'Executive metrics, realtime floor feed, leave queue, and quick action panel.', 'modules', TRUE, FALSE),
    ('module.profile', 'Individual Employee Dossier', 'Confidential individual personnel profile, contact updates, and personal attendance.', 'modules', TRUE, TRUE),
    ('module.directory', 'Workforce Directory', 'Searchable company-wide employee roster filtered by department and shift.', 'modules', TRUE, FALSE),
    ('module.leaves', 'Leave Management', 'Leave request submission, absence calendar, and approval workflow.', 'modules', TRUE, FALSE),
    ('module.payroll', 'Payroll & Disbursement', 'Monthly salary breakdown, shift allowances, deductions, and disbursement register.', 'modules', TRUE, FALSE),
    ('module.attendance', 'Daily Activity & Attendance', 'Live shift check-in/out logs across biometric, RFID, QR, and manual gates.', 'modules', TRUE, FALSE),
    ('module.biometric', 'Biometric Gate Terminal', 'TouchID fingerprint scanner and facial AI recognition kiosk for plant entry/exit.', 'modules', TRUE, FALSE),
    ('module.performance', 'Performance & Reviews', 'Line efficiency metrics, Six Sigma quality pass rates, and quarterly appraisals.', 'modules', TRUE, FALSE),
    ('module.policies', 'Company Policy & SOPs', 'ISO 45001, OSHA compliance standards, lockout/tagout, and shift handover SOPs.', 'modules', TRUE, FALSE),
    ('module.settings', 'Admin Control Center', 'Role permissions, feature toggle matrix, Supabase credentials, and audit logs.', 'modules', TRUE, TRUE),
    ('action.employee_onboard', 'Onboard New Employee', 'Create new employee accounts, assign shifts, and register direct deposit info.', 'workforce', TRUE, FALSE),
    ('action.employee_edit_any', 'Inspect & Edit Other Dossiers', 'Switch between and edit any employee individual personnel dossier.', 'workforce', TRUE, FALSE),
    ('action.performance_conduct', 'Conduct Shift Appraisals', 'Score efficiency/safety metrics and publish quarterly performance reviews.', 'workforce', TRUE, FALSE),
    ('action.biometric_punch', 'Execute Biometric Check-In / Out', 'Allow users to submit fingerprint or facial recognition attendance punches.', 'operations', TRUE, FALSE),
    ('action.leave_approve_reject', 'Approve / Reject Leave Requests', 'Authorize or decline pending annual, sick, casual, and shift-swap requests.', 'operations', TRUE, FALSE),
    ('action.attendance_override', 'Manual Attendance Override', 'Submit signed supervisor overrides for missed badges or gate offline events.', 'operations', TRUE, FALSE),
    ('action.broadcast_announcement', 'Plant-Wide Broadcasts', 'Dispatch high-priority safety or shift announcements to connected portals.', 'operations', TRUE, FALSE),
    ('action.view_all_bank_details', 'View Workforce Bank Ledgers', 'Unmask account numbers and IFSC/SWIFT routing codes across personnel.', 'finance', TRUE, FALSE),
    ('action.payroll_process', 'Process Monthly Payroll Batch', 'Advance payroll cycles, calculate net payouts, and trigger disbursements.', 'finance', TRUE, FALSE),
    ('action.manage_feature_toggles', 'Manage Feature Toggles & RBAC', 'Modify global feature kill-switches and per-role permission toggles.', 'governance', TRUE, TRUE),
    ('action.manage_supabase_config', 'Configure Supabase Backend', 'Edit database connection credentials, RLS references, and Edge Functions.', 'governance', TRUE, TRUE)
ON CONFLICT (key) DO UPDATE SET
    name = EXCLUDED.name,
    description = EXCLUDED.description,
    category = EXCLUDED.category,
    is_core_safety = EXCLUDED.is_core_safety;

-- Seed default role-permission matrix
INSERT INTO public.role_feature_permissions (role_slug, feature_key, is_enabled)
SELECT r.slug, ff.key,
    CASE
        WHEN r.slug IN ('super_admin', 'admin') THEN TRUE
        WHEN r.slug = 'hr_manager' THEN ff.key NOT IN ('module.settings', 'action.manage_feature_toggles', 'action.manage_supabase_config')
        WHEN r.slug = 'payroll_officer' THEN ff.key IN (
            'module.dashboard', 'module.profile', 'module.directory', 'module.payroll',
            'module.attendance', 'module.policies', 'action.view_all_bank_details',
            'action.payroll_process', 'action.biometric_punch'
        )
        WHEN r.slug = 'supervisor' THEN ff.key IN (
            'module.dashboard', 'module.profile', 'module.directory', 'module.leaves',
            'module.attendance', 'module.biometric', 'module.performance', 'module.policies',
            'action.employee_edit_any', 'action.leave_approve_reject',
            'action.attendance_override', 'action.performance_conduct',
            'action.broadcast_announcement', 'action.biometric_punch'
        )
        WHEN r.slug = 'safety_officer' THEN ff.key IN (
            'module.dashboard', 'module.profile', 'module.directory', 'module.attendance',
            'module.biometric', 'module.policies', 'action.broadcast_announcement', 'action.biometric_punch'
        )
        WHEN r.slug = 'operator' THEN ff.key IN (
            'module.profile', 'module.leaves', 'module.payroll', 'module.attendance',
            'module.biometric', 'module.performance', 'module.policies', 'action.biometric_punch'
        )
        ELSE FALSE
    END
FROM public.roles r
CROSS JOIN public.feature_flags ff
ON CONFLICT (role_slug, feature_key) DO NOTHING;
