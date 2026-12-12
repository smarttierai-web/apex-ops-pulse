-- ==============================================================================
-- APEX OPS-PULSE: HARDWARE BIOMETRIC MACHINES, ENROLLMENTS & DAILY ACTIVITY VIEW
-- Target: Supabase (PostgreSQL 15+)
-- Version: 2.1.0 (December 2026)
-- ==============================================================================

-- 1. Registered Physical & Browser Biometric Devices
CREATE TABLE IF NOT EXISTS public.biometric_devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    device_code TEXT UNIQUE NOT NULL,
    name TEXT NOT NULL,
    vendor TEXT NOT NULL CHECK (vendor IN ('zkteco', 'essl', 'suprema', 'hikvision', 'webauthn', 'usb_serial')),
    ip_address TEXT NOT NULL DEFAULT '192.168.10.50',
    port INT NOT NULL DEFAULT 4370,
    protocol TEXT NOT NULL CHECK (protocol IN ('adms_http_push', 'webhook_json', 'tcp_bridge', 'webauthn', 'usb_hid_serial')),
    location_gate TEXT NOT NULL,
    webhook_secret TEXT NOT NULL DEFAULT encode(gen_random_bytes(16), 'hex'),
    status TEXT NOT NULL DEFAULT 'online' CHECK (status IN ('online', 'offline', 'syncing')),
    last_heartbeat_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    created_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now())
);

-- 2. Employee Biometric Enrollments (Maps Workforce User <-> Hardware Device PIN/Template)
CREATE TABLE IF NOT EXISTS public.biometric_enrollments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    device_id UUID NOT NULL REFERENCES public.biometric_devices(id) ON DELETE CASCADE,
    device_user_pin TEXT NOT NULL,
    biometric_type TEXT NOT NULL CHECK (biometric_type IN ('fingerprint', 'face', 'rfid_palm', 'webauthn')),
    finger_index INT,
    template_hash TEXT NOT NULL,
    webauthn_credential_id TEXT,
    status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'revoked')),
    enrolled_at TIMESTAMPTZ NOT NULL DEFAULT timezone('utc'::text, now()),
    CONSTRAINT uq_device_pin UNIQUE (device_id, device_user_pin)
);

-- 3. Extend attendance_logs with hardware device & confidence telemetry
ALTER TABLE public.attendance_logs
    ADD COLUMN IF NOT EXISTS device_id UUID REFERENCES public.biometric_devices(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS device_code TEXT,
    ADD COLUMN IF NOT EXISTS gate_name TEXT,
    ADD COLUMN IF NOT EXISTS verify_confidence NUMERIC(5, 2) DEFAULT 99.5;

CREATE INDEX IF NOT EXISTS idx_bio_enroll_user ON public.biometric_enrollments(user_id);
CREATE INDEX IF NOT EXISTS idx_bio_enroll_pin ON public.biometric_enrollments(device_user_pin);
CREATE INDEX IF NOT EXISTS idx_attendance_device ON public.attendance_logs(device_id, timestamp DESC);

-- 4. Daily Employee Activity Summary View (Start of Day, End of Day, Worked Duration)
CREATE OR REPLACE VIEW public.daily_employee_activity AS
WITH day_punches AS (
    SELECT
        al.user_id,
        (al.timestamp AT TIME ZONE 'UTC')::DATE AS activity_date,
        MIN(al.timestamp) FILTER (WHERE al.type = 'check_in') AS day_start_at,
        MAX(al.timestamp) FILTER (WHERE al.type = 'check_out') AS day_end_at,
        COUNT(*) FILTER (WHERE al.type = 'break') AS break_count,
        COUNT(*) AS total_punches,
        (ARRAY_AGG(al.type ORDER BY al.timestamp DESC))[1] AS latest_punch_type
    FROM public.attendance_logs al
    GROUP BY al.user_id, (al.timestamp AT TIME ZONE 'UTC')::DATE
)
SELECT
    dp.activity_date,
    p.id AS user_id,
    p.employee_id,
    p.first_name || ' ' || p.last_name AS full_name,
    p.department,
    p.shift,
    dp.day_start_at,
    dp.day_end_at,
    dp.break_count,
    dp.total_punches,
    COALESCE(
        ROUND(EXTRACT(EPOCH FROM (COALESCE(dp.day_end_at, NOW()) - dp.day_start_at)) / 60.0),
        0
    )::INT AS worked_minutes,
    CASE
        WHEN dp.day_start_at IS NULL THEN 'not_started'
        WHEN dp.latest_punch_type = 'break' THEN 'on_break'
        WHEN dp.latest_punch_type = 'check_in' THEN 'on_floor'
        WHEN dp.day_end_at IS NOT NULL THEN 'completed_day'
        ELSE 'not_started'
    END AS day_status
FROM day_punches dp
JOIN public.profiles p ON p.id = dp.user_id;

-- 5. RLS Policies for Biometric Hardware & Enrollments
ALTER TABLE public.biometric_devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.biometric_enrollments ENABLE ROW LEVEL SECURITY;

CREATE POLICY "Authenticated users read biometric devices"
    ON public.biometric_devices FOR SELECT TO authenticated USING (true);

CREATE POLICY "Admins and safety manage biometric devices"
    ON public.biometric_devices FOR ALL TO authenticated
    USING (public.is_role_in(ARRAY['super_admin', 'admin', 'hr_manager', 'safety_officer']))
    WITH CHECK (public.is_role_in(ARRAY['super_admin', 'admin', 'hr_manager', 'safety_officer']));

CREATE POLICY "Users view own biometric enrollment or supervisors view all"
    ON public.biometric_enrollments FOR SELECT TO authenticated
    USING (auth.uid() = user_id OR public.is_supervisor() OR public.has_feature_access('action.biometric_punch'));

CREATE POLICY "Authorized staff enroll biometrics"
    ON public.biometric_enrollments FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id OR public.is_admin_or_hr() OR public.has_feature_access('action.biometric_punch'));

CREATE POLICY "Admins manage biometric enrollments"
    ON public.biometric_enrollments FOR UPDATE TO authenticated
    USING (public.is_admin_or_hr() OR auth.uid() = user_id);

-- 6. Enable Realtime on Biometric Devices & Enrollments
ALTER PUBLICATION supabase_realtime ADD TABLE public.biometric_devices;
ALTER PUBLICATION supabase_realtime ADD TABLE public.biometric_enrollments;

-- 7. Seed Plant Biometric Terminals
INSERT INTO public.biometric_devices (device_code, name, vendor, ip_address, port, protocol, location_gate, status)
VALUES
    ('BIO-GATE-ALPHA', 'ZKTeco SpeedFace V5L — Gate Alpha', 'zkteco', '192.168.10.21', 4370, 'adms_http_push', 'Assembly Line Gate Alpha', 'online'),
    ('BIO-GATE-QC', 'Suprema BioStation 3 — QC Entry', 'suprema', '192.168.10.22', 51211, 'webhook_json', 'Quality Control Cleanroom', 'online'),
    ('BIO-GATE-DOCK', 'eSSL X990 — Logistics Dock B', 'essl', '192.168.10.23', 4370, 'adms_http_push', 'Warehouse & Supply Dock B', 'online'),
    ('BIO-WEBAUTHN-LOCAL', 'Workstation TouchID / USB Reader', 'webauthn', '127.0.0.1', 443, 'webauthn', 'HR & Operator Kiosk Browser', 'online')
ON CONFLICT (device_code) DO NOTHING;
