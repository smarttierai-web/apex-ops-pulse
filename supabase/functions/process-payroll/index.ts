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

  const { context, errorResponse } = await requireAuthorizedFeature(req, 'action.payroll_process');
  if (errorResponse || !context) {
    return jsonResponse({ error: errorResponse?.message }, errorResponse?.status || 403);
  }

  const { payrollMonth, targetStatus } = await req.json();
  const month = payrollMonth || 'October 2026';
  const nextStatus = targetStatus === 'disbursed' ? 'disbursed' : 'processing';

  const { data: updated, error } = await context.adminClient
    .from('payroll_records')
    .update({ status: nextStatus })
    .eq('payroll_month', month)
    .select();

  if (error) {
    return jsonResponse({ error: error.message }, 400);
  }

  await context.adminClient.from('audit_logs').insert({
    actor_id: context.userId,
    actor_name: context.fullName,
    actor_role: context.role,
    action: nextStatus === 'disbursed' ? 'PAYROLL_DISBURSED' : 'PAYROLL_BATCH_PROCESSED',
    target_type: 'payroll',
    target_id: month,
    details: `Updated ${updated?.length || 0} payroll records for [${month}] to status [${nextStatus}]`
  });

  return jsonResponse({
    success: true,
    payrollMonth: month,
    status: nextStatus,
    processedCount: updated?.length || 0
  });
});
