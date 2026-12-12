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

  const { context, errorResponse } = await requireAuthorizedFeature(req, 'action.employee_onboard');
  if (errorResponse || !context) {
    return jsonResponse({ error: errorResponse?.message }, errorResponse?.status || 403);
  }

  const body = await req.json();
  const { profile, bankDetails, email, temporaryPassword } = body;

  if (!profile?.first_name || !profile?.last_name || !profile?.employee_id) {
    return jsonResponse({ error: 'Missing required profile fields (first_name, last_name, employee_id).' }, 400);
  }

  const generatedEmail = email || `${profile.employee_id.toLowerCase()}@apexopspulse.local`;
  const password = temporaryPassword || crypto.randomUUID();

  // 1. Create auth user via service_role so profiles.id FK to auth.users(id) succeeds
  const { data: createdUser, error: authErr } = await context.adminClient.auth.admin.createUser({
    email: generatedEmail,
    password,
    email_confirm: true,
    user_metadata: {
      first_name: profile.first_name,
      last_name: profile.last_name,
      role: profile.role || 'operator',
      department: profile.department || 'Assembly',
      shift: profile.shift || 'General (09:00-18:00)'
    }
  });

  if (authErr || !createdUser.user) {
    return jsonResponse({ error: authErr?.message || 'Failed to create auth user.' }, 400);
  }

  const userId = createdUser.user.id;

  // 2. Upsert complete profile fields
  const { data: savedProfile, error: profErr } = await context.adminClient
    .from('profiles')
    .upsert({
      id: userId,
      employee_id: profile.employee_id,
      first_name: profile.first_name,
      last_name: profile.last_name,
      avatar_url: profile.avatar_url,
      role: profile.role || 'operator',
      department: profile.department || 'Assembly',
      shift: profile.shift || 'General (09:00-18:00)',
      phone: profile.phone,
      address: profile.address,
      emergency_contact: profile.emergency_contact,
      status: profile.status || 'active'
    })
    .select()
    .single();

  if (profErr) {
    return jsonResponse({ error: profErr.message }, 400);
  }

  // 3. Insert bank details if supplied
  let savedBank = null;
  if (bankDetails?.account_number) {
    const { data: bnk, error: bnkErr } = await context.adminClient
      .from('bank_details')
      .upsert({
        user_id: userId,
        account_name: bankDetails.account_name || `${profile.first_name} ${profile.last_name}`,
        account_number: bankDetails.account_number,
        bank_name: bankDetails.bank_name || 'Apex Corporate Partner Bank',
        ifsc_code: bankDetails.ifsc_code || 'APEX0092B'
      })
      .select()
      .single();

    if (!bnkErr) savedBank = bnk;
  }

  // 4. Write governance audit log
  await context.adminClient.from('audit_logs').insert({
    actor_id: context.userId,
    actor_name: context.fullName,
    actor_role: context.role,
    action: 'EMPLOYEE_ONBOARDED',
    target_type: 'profile',
    target_id: profile.employee_id,
    details: `Onboarded ${profile.first_name} ${profile.last_name} (${profile.employee_id}) with role [${profile.role}]`
  });

  return jsonResponse({
    profile: { ...savedProfile, bank_details: savedBank },
    authEmail: generatedEmail
  }, 201);
});
