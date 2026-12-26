// Supabase Edge Function: admin-manage-users (v2 schema)
// Deploy with: supabase functions deploy admin-manage-users
// Uses SUPABASE_SERVICE_ROLE_KEY strictly on the server side.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.49.4';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
    const serviceRoleKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) {
      return new Response(JSON.stringify({ error: 'Missing Authorization header' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const adminClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: { autoRefreshToken: false, persistSession: false },
    });

    const token = authHeader.replace('Bearer ', '');
    const { data: callerData, error: callerErr } = await adminClient.auth.getUser(token);
    if (callerErr || !callerData.user) {
      return new Response(JSON.stringify({ error: 'Invalid session' }), {
        status: 401,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const { data: callerProfile } = await adminClient
      .from('profiles')
      .select('role, account_status')
      .eq('auth_user_id', callerData.user.id)
      .single();

    if (!callerProfile || callerProfile.role !== 'admin' || callerProfile.account_status !== 'active') {
      return new Response(JSON.stringify({ error: 'Forbidden: Admin access required' }), {
        status: 403,
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    const body = await req.json();
    const { action } = body;

    if (action === 'create_student') {
      const { student_name, email, roll_number, bucket, reviewer_id, department, semester, section, batch } = body;
      const tempPassword = body.temp_password || 'Rec@2026';

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password: tempPassword,
        email_confirm: true,
        user_metadata: { role: 'student', full_name: student_name },
      });
      if (createErr) throw createErr;

      const authUserId = created.user.id;
      await adminClient.from('profiles').insert({
        auth_user_id: authUserId,
        role: 'student',
        full_name: student_name,
        email: String(email).trim().toLowerCase(),
        department: department || 'Information Technology',
        account_status: 'active',
        must_change_password: true,
      });
      await adminClient.from('students').insert({
        auth_user_id: authUserId,
        student_name,
        roll_number: String(roll_number).trim(),
        email: String(email).trim().toLowerCase(),
        bucket: bucket || '',
        reviewer_id: reviewer_id || null,
        department: department || 'Information Technology',
        semester: Number(semester || 6),
        section: section || '',
        batch: batch || '2024-2028',
        account_status: 'active',
        must_change_password: true,
      });

      return new Response(JSON.stringify({ success: true, auth_user_id: authUserId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create_reviewer') {
      const { faculty_id, faculty_name, email, designation, department, cabin_or_room } = body;
      const tempPassword = body.temp_password || 'Rec@2026';

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password: tempPassword,
        email_confirm: true,
        user_metadata: { role: 'reviewer', full_name: faculty_name },
      });
      if (createErr) throw createErr;

      const authUserId = created.user.id;
      await adminClient.from('profiles').insert({
        auth_user_id: authUserId,
        role: 'reviewer',
        full_name: faculty_name,
        email: String(email).trim().toLowerCase(),
        department: department || 'Information Technology',
        account_status: 'active',
        must_change_password: true,
      });
      await adminClient.from('reviewers').insert({
        auth_user_id: authUserId,
        faculty_id: String(faculty_id).trim().toUpperCase(),
        faculty_name,
        email: String(email).trim().toLowerCase(),
        designation: designation || '',
        department: department || 'Information Technology',
        cabin_or_room: cabin_or_room || '',
        account_status: 'active',
        must_change_password: true,
      });

      return new Response(JSON.stringify({ success: true, auth_user_id: authUserId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'create_coordinator') {
      const { full_name, email, phone, department } = body;
      const tempPassword = body.temp_password || 'Rec@2026';

      const { data: created, error: createErr } = await adminClient.auth.admin.createUser({
        email: String(email).trim().toLowerCase(),
        password: tempPassword,
        email_confirm: true,
        user_metadata: { role: 'coordinator', full_name },
      });
      if (createErr) throw createErr;

      const authUserId = created.user.id;
      const { error: profErr } = await adminClient.from('profiles').insert({
        auth_user_id: authUserId,
        role: 'coordinator',
        full_name,
        email: String(email).trim().toLowerCase(),
        phone: phone || '',
        department: department || 'Information Technology',
        account_status: 'active',
        must_change_password: true,
      });
      if (profErr) throw profErr;

      return new Response(JSON.stringify({ success: true, auth_user_id: authUserId }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    if (action === 'reset_password') {
      const { auth_user_id, new_password } = body;
      const { error: resetErr } = await adminClient.auth.admin.updateUserById(auth_user_id, {
        password: new_password || 'Rec@2026',
      });
      if (resetErr) throw resetErr;

      await adminClient.from('profiles').update({ must_change_password: true }).eq('auth_user_id', auth_user_id);
      await adminClient.from('students').update({ must_change_password: true }).eq('auth_user_id', auth_user_id);
      await adminClient.from('reviewers').update({ must_change_password: true }).eq('auth_user_id', auth_user_id);

      return new Response(JSON.stringify({ success: true }), {
        headers: { ...corsHeaders, 'Content-Type': 'application/json' },
      });
    }

    return new Response(JSON.stringify({ error: `Unknown action: ${action}` }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  } catch (err) {
    return new Response(JSON.stringify({ error: err instanceof Error ? err.message : 'Server error' }), {
      status: 400,
      headers: { ...corsHeaders, 'Content-Type': 'application/json' },
    });
  }
});
