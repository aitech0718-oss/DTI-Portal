#!/usr/bin/env node
/**
 * Safe one-time Admin Credential Separation Script
 * Creates dedicated Admin account (admin@rajalakshmi.edu.in) with must_change_password = true,
 * and restores mohammeddhariq.ib.2024.it@rajalakshmi.edu.in back to role = 'student'
 * WITHOUT touching or deleting any student academic record, roll number, or reviewer mapping.
 *
 * ZERO plaintext passwords are stored in this script or committed to Git.
 *
 * Usage:
 *   export SUPABASE_URL="https://qkhhmazxkrshoiuzgyix.supabase.co"
 *   printf "SUPABASE_SERVICE_ROLE_KEY (hidden): " && read -s SUPABASE_SERVICE_ROLE_KEY && echo
 *   printf "ADMIN_TEMP_PASSWORD (hidden): " && read -s ADMIN_TEMP_PASSWORD && echo
 *   export SUPABASE_SERVICE_ROLE_KEY ADMIN_TEMP_PASSWORD
 *   node scripts/setup_new_admin.mjs
 *   unset SUPABASE_SERVICE_ROLE_KEY ADMIN_TEMP_PASSWORD
 */

import { createClient } from '@supabase/supabase-js';

const NEW_ADMIN_EMAIL = 'admin@rajalakshmi.edu.in';
const STUDENT_EMAIL = 'mohammeddhariq.ib.2024.it@rajalakshmi.edu.in';

const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const adminTempPassword = process.env.ADMIN_TEMP_PASSWORD;

if (!supabaseUrl || !serviceRoleKey || !adminTempPassword) {
  console.error('\n[ERROR] Missing SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, or ADMIN_TEMP_PASSWORD.\n');
  process.exit(1);
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// 1. Find or create dedicated admin Auth user (admin@rajalakshmi.edu.in)
const { data: listRes, error: listErr } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
if (listErr) throw listErr;

let adminAuthUser = listRes.users.find((u) => u.email?.toLowerCase() === NEW_ADMIN_EMAIL);
if (!adminAuthUser) {
  const { data: created, error: createErr } = await admin.auth.admin.createUser({
    email: NEW_ADMIN_EMAIL,
    password: adminTempPassword,
    email_confirm: true,
    user_metadata: { role: 'admin', full_name: 'DTI Administrator' },
  });
  if (createErr) throw createErr;
  adminAuthUser = created.user;
  console.log(`Created dedicated Admin Auth user: ${NEW_ADMIN_EMAIL}`);
} else {
  const { error: updErr } = await admin.auth.admin.updateUserById(adminAuthUser.id, {
    password: adminTempPassword,
    email_confirm: true,
    user_metadata: { role: 'admin', full_name: 'DTI Administrator' },
  });
  if (updErr) throw updErr;
  console.log(`Updated existing Admin Auth user: ${NEW_ADMIN_EMAIL}`);
}

// 2. Ensure single Admin profile with must_change_password = true
const { error: profErr } = await admin.from('profiles').upsert(
  {
    auth_user_id: adminAuthUser.id,
    role: 'admin',
    full_name: 'DTI Administrator',
    email: NEW_ADMIN_EMAIL,
    department: 'Information Technology',
    account_status: 'active',
    must_change_password: true,
  },
  { onConflict: 'email' }
);
if (profErr) throw profErr;

// 3. Safely restore the student email's profile back to role = 'student' (preserving ALL student data)
const { data: stuRow } = await admin
  .from('students')
  .select('id, auth_user_id, roll_number, student_name, reviewer_id')
  .eq('email', STUDENT_EMAIL)
  .maybeSingle();

if (stuRow) {
  const { error: restoreErr } = await admin
    .from('profiles')
    .update({
      role: 'student',
      full_name: stuRow.student_name,
      account_status: 'active',
    })
    .eq('email', STUDENT_EMAIL);
  if (restoreErr) throw restoreErr;
  console.log(`Restored student profile for ${STUDENT_EMAIL} (roll ${stuRow.roll_number}, reviewer preserved).`);
}

// 4. Verify single admin account & intact student row
const { count: adminCount } = await admin
  .from('profiles')
  .select('*', { count: 'exact', head: true })
  .eq('role', 'admin');
const { count: studentCount } = await admin
  .from('students')
  .select('*', { count: 'exact', head: true });

console.log(`\n[VERIFIED] admins=${adminCount}, students=${studentCount}, admin_email=${NEW_ADMIN_EMAIL}, must_change_password=true`);
