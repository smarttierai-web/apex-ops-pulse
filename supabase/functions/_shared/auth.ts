import { createClient, SupabaseClient } from 'https://esm.sh/@supabase/supabase-js@2';

export interface AuthContext {
  userId: string;
  role: string;
  fullName: string;
  userClient: SupabaseClient;
  adminClient: SupabaseClient;
}

export async function requireAuthorizedFeature(
  req: Request,
  requiredFeature?: string
): Promise<{ context?: AuthContext; errorResponse?: { status: number; message: string } }> {
  const supabaseUrl = Deno.env.get('SUPABASE_URL');
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY');
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY');

  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    return { errorResponse: { status: 500, message: 'Missing Supabase server environment configuration.' } };
  }

  const authHeader = req.headers.get('Authorization');
  if (!authHeader) {
    return { errorResponse: { status: 401, message: 'Missing Authorization header.' } };
  }

  const userClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: authHeader } }
  });
  const adminClient = createClient(supabaseUrl, serviceRoleKey);

  const { data: userData, error: userErr } = await userClient.auth.getUser();
  if (userErr || !userData.user) {
    return { errorResponse: { status: 401, message: 'Invalid or expired session token.' } };
  }

  const { data: profile, error: profErr } = await adminClient
    .from('profiles')
    .select('id, role, first_name, last_name, status')
    .eq('id', userData.user.id)
    .single();

  if (profErr || !profile) {
    return { errorResponse: { status: 403, message: 'User profile not found in workforce directory.' } };
  }

  if (profile.status === 'inactive') {
    return { errorResponse: { status: 403, message: 'Account is currently inactive.' } };
  }

  if (requiredFeature) {
    const { data: allowed, error: featErr } = await userClient.rpc('has_feature_access', {
      p_feature_key: requiredFeature
    });

    if (featErr || !allowed) {
      return {
        errorResponse: {
          status: 403,
          message: `Access denied: Role [${profile.role}] lacks enabled feature [${requiredFeature}].`
        }
      };
    }
  }

  return {
    context: {
      userId: profile.id,
      role: profile.role,
      fullName: `${profile.first_name} ${profile.last_name}`.trim(),
      userClient,
      adminClient
    }
  };
}
