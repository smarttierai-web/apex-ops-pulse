import { serve } from 'https://deno.land/std@0.224.0/http/server.ts';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { requireAuthorizedFeature } from '../_shared/auth.ts';

serve(async (req: Request) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }

  if (req.method === 'GET') {
    const { context, errorResponse } = await requireAuthorizedFeature(req);
    if (errorResponse || !context) {
      return jsonResponse({ error: errorResponse?.message }, errorResponse?.status || 401);
    }

    const { data: effectiveFeatures } = await context.userClient.rpc('get_effective_features');
    const canManage = Boolean(effectiveFeatures?.['action.manage_feature_toggles']);

    if (!canManage) {
      return jsonResponse({
        role: context.role,
        effectiveFeatures: effectiveFeatures || {}
      });
    }

    const [rolesRes, flagsRes, permsRes, auditRes] = await Promise.all([
      context.adminClient.from('roles').select('*').order('hierarchy_level', { ascending: false }),
      context.adminClient.from('feature_flags').select('*').order('category').order('key'),
      context.adminClient.from('role_feature_permissions').select('*'),
      context.adminClient.from('audit_logs').select('*').order('created_at', { ascending: false }).limit(50)
    ]);

    return jsonResponse({
      role: context.role,
      effectiveFeatures: effectiveFeatures || {},
      roles: rolesRes.data || [],
      featureFlags: flagsRes.data || [],
      rolePermissions: permsRes.data || [],
      auditLogs: auditRes.data || []
    });
  }

  if (req.method === 'PATCH') {
    const { context, errorResponse } = await requireAuthorizedFeature(req, 'action.manage_feature_toggles');
    if (errorResponse || !context) {
      return jsonResponse({ error: errorResponse?.message }, errorResponse?.status || 403);
    }

    const payload = await req.json();

    if (payload.scope === 'global') {
      const { error } = await context.userClient.rpc('toggle_global_feature', {
        p_feature_key: payload.featureKey,
        p_enabled: Boolean(payload.enabled)
      });
      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({ success: true, scope: 'global', featureKey: payload.featureKey, enabled: Boolean(payload.enabled) });
    }

    if (payload.scope === 'role') {
      const { error } = await context.userClient.rpc('toggle_role_feature', {
        p_role: payload.roleSlug,
        p_feature_key: payload.featureKey,
        p_enabled: Boolean(payload.enabled)
      });
      if (error) return jsonResponse({ error: error.message }, 400);
      return jsonResponse({
        success: true,
        scope: 'role',
        roleSlug: payload.roleSlug,
        featureKey: payload.featureKey,
        enabled: Boolean(payload.enabled)
      });
    }

    return jsonResponse({ error: 'Invalid toggle scope. Expected "global" or "role".' }, 400);
  }

  return jsonResponse({ error: 'Method not allowed' }, 405);
});
