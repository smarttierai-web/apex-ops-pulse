import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuthorizedFeature } from '../_shared/auth.ts';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method !== 'POST') {
    return jsonResponse({ error: 'Method not allowed' }, 405);
  }

  const { context, errorResponse } = await requireAuthorizedFeature(req, 'action.biometric_punch');
  if (errorResponse || !context) {
    return jsonResponse({ error: errorResponse?.message }, errorResponse?.status || 403);
  }

  const body = await req.json();
  const { userId, deviceId, deviceUserPin, biometricType, fingerIndex, templateHash, webauthnCredentialId } = body;

  if (!userId || !deviceId || !deviceUserPin || !biometricType) {
    return jsonResponse({ error: 'Missing required enrollment fields (userId, deviceId, deviceUserPin, biometricType).' }, 400);
  }

  const { data: enrollment, error } = await context.adminClient
    .from('biometric_enrollments')
    .upsert({
      user_id: userId,
      device_id: deviceId,
      device_user_pin: String(deviceUserPin).trim(),
      biometric_type: biometricType,
      finger_index: fingerIndex ?? 1,
      template_hash: templateHash || `ISO-19794-${crypto.randomUUID().slice(0, 12).toUpperCase()}`,
      webauthn_credential_id: webauthnCredentialId || null,
      status: 'active',
      enrolled_at: new Date().toISOString()
    }, { onConflict: 'device_id,device_user_pin' })
    .select()
    .single();

  if (error) {
    return jsonResponse({ error: error.message }, 400);
  }

  await context.adminClient.from('audit_logs').insert({
    actor_id: context.userId,
    actor_name: context.fullName,
    actor_role: context.role,
    action: 'BIOMETRIC_TEMPLATE_ENROLLED',
    target_type: 'attendance',
    target_id: String(deviceUserPin),
    details: `Registered [${biometricType}] template for PIN ${deviceUserPin} on device ${deviceId}`
  });

  return jsonResponse({ success: true, enrollment }, 201);
});
