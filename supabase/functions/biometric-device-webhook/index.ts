import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';

/**
 * Hardware Biometric Machine Push Endpoint
 * Supports:
 * 1) JSON webhook from ZKTeco/Suprema/Hikvision/LAN bridge:
 *    POST { deviceCode, deviceSecret, deviceUserPin?, employeeId?, type?: 'check_in'|'check_out'|'break', verifyMode?, timestamp?, confidence? }
 * 2) ZKTeco / eSSL ADMS iClock HTTP Push (text/plain tab-separated lines):
 *    POST ?SN=BIO-GATE-ALPHA&table=ATTLOG  body: "1028\t2026-12-12 09:05:11\t0\t1"
 * 3) Heartbeat ping:
 *    GET ?SN=BIO-GATE-ALPHA
 */
serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');
  if (!supabaseUrl || !serviceRoleKey) {
    return jsonResponse({ error: 'Server environment missing Supabase credentials.' }, 500);
  }

  const adminClient = createClient(supabaseUrl, serviceRoleKey);
  const url = new URL(req.url);

  // Device heartbeat check (ADMS / LAN monitor)
  if (req.method === 'GET') {
    const sn = url.searchParams.get('SN') || url.searchParams.get('deviceCode');
    if (sn) {
      await adminClient
        .from('biometric_devices')
        .update({ status: 'online', last_heartbeat_at: new Date().toISOString() })
        .eq('device_code', sn);
    }
    return new Response('OK', { status: 200, headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const contentType = req.headers.get('content-type') || '';
  const deviceHeaderSecret = req.headers.get('x-device-secret') || '';

  let deviceCode = url.searchParams.get('SN') || '';
  let deviceUserPin = '';
  let employeeId = '';
  let requestedType: 'check_in' | 'check_out' | 'break' | undefined;
  let timestamp = new Date().toISOString();
  let confidence = 99.6;
  let verifyMode = 'fingerprint';

  if (contentType.includes('application/json')) {
    const body = await req.json();
    deviceCode = body.deviceCode || deviceCode;
    deviceUserPin = String(body.deviceUserPin || '').trim();
    employeeId = String(body.employeeId || '').trim();
    requestedType = body.type;
    timestamp = body.timestamp || timestamp;
    confidence = Number(body.confidence || 99.6);
    verifyMode = body.verifyMode || 'fingerprint';
  } else {
    // Parse ZKTeco / eSSL ADMS ATTLOG plain text line: PIN \t DATETIME \t STATUS(0=in,1=out,2=break) \t VERIFY_MODE
    const raw = (await req.text()).trim();
    const firstLine = raw.split(/\r?\n/)[0] || '';
    const parts = firstLine.split('\t');
    deviceUserPin = (parts[0] || '').trim();
    if (parts[1]) timestamp = new Date(parts[1].replace(' ', 'T') + 'Z').toISOString();
    const statusCode = (parts[2] || '').trim();
    if (statusCode === '0') requestedType = 'check_in';
    else if (statusCode === '1') requestedType = 'check_out';
    else if (statusCode === '2' || statusCode === '3') requestedType = 'break';
    verifyMode = parts[3] === '15' ? 'face' : 'fingerprint';
  }

  if (!deviceCode) {
    return jsonResponse({ error: 'Missing deviceCode or SN parameter.' }, 400);
  }

  const { data: device, error: devErr } = await adminClient
    .from('biometric_devices')
    .select('*')
    .eq('device_code', deviceCode)
    .single();

  if (devErr || !device) {
    return jsonResponse({ error: `Unknown biometric terminal [${deviceCode}].` }, 404);
  }

  // Verify secret when supplied on JSON webhook calls
  if (contentType.includes('application/json') && deviceHeaderSecret && device.webhook_secret !== deviceHeaderSecret) {
    return jsonResponse({ error: 'Invalid x-device-secret credential.' }, 401);
  }

  // Resolve employee via enrollment PIN or employee_id
  let userId: string | null = null;
  let resolvedProfile: any = null;

  if (deviceUserPin) {
    const { data: enrollment } = await adminClient
      .from('biometric_enrollments')
      .select('user_id, profiles(*)')
      .eq('device_id', device.id)
      .eq('device_user_pin', deviceUserPin)
      .eq('status', 'active')
      .single();

    if (enrollment) {
      userId = enrollment.user_id;
      resolvedProfile = enrollment.profiles;
    }
  }

  if (!userId && employeeId) {
    const { data: profile } = await adminClient
      .from('profiles')
      .select('*')
      .eq('employee_id', employeeId)
      .single();

    if (profile) {
      userId = profile.id;
      resolvedProfile = profile;
    }
  }

  if (!userId) {
    return jsonResponse({ error: 'Unrecognized employee PIN or badge on biometric terminal.' }, 404);
  }

  // Auto-detect Check-In vs Check-Out if terminal sends generic punch without explicit direction
  let finalType = requestedType;
  if (!finalType) {
    const { data: latestLogs } = await adminClient
      .from('attendance_logs')
      .select('type')
      .eq('user_id', userId)
      .order('timestamp', { ascending: false })
      .limit(1);

    finalType = latestLogs?.[0]?.type === 'check_in' ? 'check_out' : 'check_in';
  }

  const { data: inserted, error: insErr } = await adminClient
    .from('attendance_logs')
    .insert({
      user_id: userId,
      type: finalType,
      timestamp,
      method: 'biometric',
      device_id: device.id,
      device_code: device.device_code,
      gate_name: device.location_gate,
      verify_confidence: confidence,
      notes: `${device.name} [${verifyMode.toUpperCase()}] PIN:${deviceUserPin || resolvedProfile?.employee_id}`
    })
    .select()
    .single();

  if (insErr) {
    return jsonResponse({ error: insErr.message }, 400);
  }

  await adminClient
    .from('biometric_devices')
    .update({ status: 'online', last_heartbeat_at: new Date().toISOString() })
    .eq('id', device.id);

  return jsonResponse({
    success: true,
    punch: inserted,
    employee: {
      id: userId,
      employee_id: resolvedProfile?.employee_id,
      name: `${resolvedProfile?.first_name || ''} ${resolvedProfile?.last_name || ''}`.trim()
    }
  }, 201);
});
