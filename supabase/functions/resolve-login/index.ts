// Supabase Edge Function: resolve-login (v2 + Server-Side Audit Logging)
// Deploy with: supabase functions deploy resolve-login --use-api --no-verify-jwt
// Never logs passwords, tokens, or secrets.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const GENERIC_ERROR = 'Invalid login ID or password.';

const attempts = new Map<string, number[]>();
function isRateLimited(key: string): boolean {
  const now = Date.now();
  const windowMs = 60_000;
  const recent = (attempts.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= 10) return true;
  recent.push(now);
  attempts.set(key, recent);
  return false;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders });
  }
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ error: 'Method not allowed' }), {
      status: 405,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const adminClient = createClient(supabaseUrl, serviceRoleKey, {
    auth: { autoRefreshToken: false, persistSession: false },
  });

  async function writeAudit(entry: {
    actor_id?: string | null;
    actor_role?: string | null;
    user_name: string;
    login_id: string;
    action: string;
    description: string;
    status: 'success' | 'failed';
    reason?: string;
  }) {
    try {
      await adminClient.from('audit_logs').insert({
        actor_id: entry.actor_id ?? null,
        actor_role: entry.actor_role ?? null,
        user_name: entry.user_name,
        login_id: entry.login_id.slice(0, 120),
        action: entry.action,
        module: 'Authentication',
        description: entry.description,
        entity_type: 'auth',
        status: entry.status,
        metadata: entry.reason ? { reason: entry.reason } : {},
      });
    } catch {
      // Never break login response if audit insert fails
    }
  }

  try {
    const { identifier, password } = (await req.json()) as {
      identifier?: string;
      password?: string;
    };

    const rawId = String(identifier ?? '').trim();
    const rawPwd = String(password ?? '');
    if (!rawId || !rawPwd) {
      return new Response(JSON.stringify({ error: GENERIC_ERROR }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const clientIp = req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ?? 'unknown';
    if (isRateLimited(`${clientIp}:${rawId.toLowerCase()}`)) {
      await writeAudit({
        user_name: 'Unknown',
        login_id: rawId,
        action: 'auth.login_rate_limited',
        description: `Rate-limited login attempts for "${rawId.slice(0, 60)}".`,
        status: 'failed',
        reason: 'rate_limit',
      });
      return new Response(
        JSON.stringify({ error: 'Too many login attempts. Please wait a minute and try again.' }),
        { status: 429, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      );
    }

    let resolvedEmail: string | null = null;
    let resolvedName = 'Unknown';
    let resolvedRole: string | null = null;

    if (rawId.includes('@')) {
      resolvedEmail = rawId.toLowerCase();
    } else {
      const upper = rawId.toUpperCase();
      const { data: rev } = await adminClient
        .from('reviewers')
        .select('email, faculty_name, account_status')
        .ilike('faculty_id', upper)
        .maybeSingle();

      if (rev && rev.account_status === 'active') {
        resolvedEmail = rev.email.toLowerCase();
        resolvedName = rev.faculty_name;
        resolvedRole = 'reviewer';
      } else {
        const { data: stu } = await adminClient
          .from('students')
          .select('email, student_name, account_status')
          .eq('roll_number', rawId)
          .maybeSingle();

        if (stu && stu.account_status === 'active') {
          resolvedEmail = stu.email.toLowerCase();
          resolvedName = stu.student_name;
          resolvedRole = 'student';
        }
      }
    }

    if (!resolvedEmail) {
      await writeAudit({
        user_name: 'Unknown',
        login_id: rawId,
        action: 'auth.login_failed',
        description: `Failed login attempt with unrecognized ID "${rawId.slice(0, 60)}".`,
        status: 'failed',
        reason: 'invalid_credentials',
      });
      return new Response(JSON.stringify({ error: GENERIC_ERROR }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const authClient = createClient(supabaseUrl, anonKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });
    const { data: signInData, error: signInErr } = await authClient.auth.signInWithPassword({
      email: resolvedEmail,
      password: rawPwd,
    });

    if (signInErr || !signInData.session || !signInData.user) {
      await writeAudit({
        actor_role: resolvedRole,
        user_name: resolvedName,
        login_id: rawId,
        action: 'auth.login_failed',
        description: `Failed login attempt for "${rawId.slice(0, 60)}".`,
        status: 'failed',
        reason: 'invalid_credentials',
      });
      return new Response(JSON.stringify({ error: GENERIC_ERROR }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: profile } = await adminClient
      .from('profiles')
      .select('role, full_name, account_status')
      .eq('auth_user_id', signInData.user.id)
      .maybeSingle();

    if (!profile || profile.account_status !== 'active') {
      await writeAudit({
        actor_id: signInData.user.id,
        actor_role: profile?.role ?? null,
        user_name: profile?.full_name ?? resolvedName,
        login_id: rawId,
        action: 'auth.login_failed',
        description: `Blocked login for inactive account "${rawId.slice(0, 60)}".`,
        status: 'failed',
        reason: 'account_inactive',
      });
      return new Response(JSON.stringify({ error: GENERIC_ERROR }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    await writeAudit({
      actor_id: signInData.user.id,
      actor_role: profile.role,
      user_name: profile.full_name,
      login_id: rawId,
      action: 'auth.login_success',
      description: `${profile.full_name} logged into ${profile.role.charAt(0).toUpperCase() + profile.role.slice(1)} Portal.`,
      status: 'success',
    });

    return new Response(
      JSON.stringify({
        access_token: signInData.session.access_token,
        refresh_token: signInData.session.refresh_token,
        role: profile.role,
      }),
      { headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    );
  } catch {
    return new Response(JSON.stringify({ error: GENERIC_ERROR }), {
      status: 401,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
