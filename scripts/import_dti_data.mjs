#!/usr/bin/env node
/**
 * REC Design Thinking and Innovation Portal (GE23627, 2026-2027)
 * Idempotent Excel Import & Supabase Auth Provisioning Script
 *
 * Usage:
 *   Dry run (validates both Excel files without touching Supabase):
 *     node scripts/import_dti_data.mjs --dry-run
 *
 *   Live import (requires server-side SUPABASE_SERVICE_ROLE_KEY — NEVER put in .env frontend vars!):
 *     SUPABASE_URL=https://qkhhmazxkrshoiuzgyix.supabase.co \
 *     SUPABASE_SERVICE_ROLE_KEY=<your-service-role-key> \
 *     node scripts/import_dti_data.mjs
 */

import fs from 'node:fs';
import path from 'node:path';
import XLSX from 'xlsx';
import { createClient } from '@supabase/supabase-js';

const DRY_RUN = process.argv.includes('--dry-run');
const DEFAULT_TEMP_PASSWORD = process.env.TEMP_USER_PASSWORD || 'Rec@2026';

const FACULTY_FILE = path.resolve('data/DTI_GE23627_Faculty.xlsx');
const STUDENTS_FILE = path.resolve('data/DTI_GE23627_Students.xlsx');

const EXPECTED_COUNTS = { IT001: 50, IT002: 70, IT003: 55, IT004: 70, IT005: 70 };
const EXPECTED_TOTAL_STUDENTS = 315;
const EXPECTED_TOTAL_REVIEWERS = 5;

function fail(msg) {
  console.error(`\n[ERROR] ${msg}\n`);
  process.exit(1);
}

/** Case-insensitive / flexible column lookup helper */
function pickCol(row, candidates) {
  const keys = Object.keys(row);
  for (const cand of candidates) {
    if (Object.prototype.hasOwnProperty.call(row, cand)) return String(row[cand] ?? '').trim();
  }
  const normalizedMap = new Map(
    keys.map((k) => [k.toLowerCase().replace(/[^a-z0-9]/g, ''), k])
  );
  for (const cand of candidates) {
    const found = normalizedMap.get(cand.toLowerCase().replace(/[^a-z0-9]/g, ''));
    if (found) return String(row[found] ?? '').trim();
  }
  return '';
}

function hasAnyCol(cols, candidates) {
  const normalized = new Set(cols.map((k) => k.toLowerCase().replace(/[^a-z0-9]/g, '')));
  return candidates.some((c) => normalized.has(c.toLowerCase().replace(/[^a-z0-9]/g, '')));
}

function readExcel(filePath, label) {
  if (!fs.existsSync(filePath)) {
    fail(
      `${label} Excel file missing at: ${filePath}\nPlease place both DTI_GE23627_Faculty.xlsx and DTI_GE23627_Students.xlsx inside ./data/`
    );
  }
  const wb = XLSX.readFile(filePath, { raw: false });
  const sheetName = wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json(wb.Sheets[sheetName], { defval: '', raw: false });
  if (rows.length === 0) fail(`${label} sheet "${sheetName}" is empty.`);
  return { rows, cols: Object.keys(rows[0]), sheetName };
}

const report = {
  faculty: { read: 0, imported: 0, existing: 0, updated: 0, failed: 0, errors: [] },
  students: { read: 0, imported: 0, existing: 0, updated: 0, failed: 0, errors: [] },
  countsByFaculty: {},
  expectedByFacultyFile: {},
  countMismatches: [],
  facultyAliases: {},
  unmatchedStudents: [],
  duplicateRolls: [],
  duplicateEmails: [],
  duplicateFacultyIds: [],
};

// 1. Read & Validate Excel Sheets
const facultySheet = readExcel(FACULTY_FILE, 'Faculty');
const studentsSheet = readExcel(STUDENTS_FILE, 'Students');

const facultyChecks = [
  ['faculty_id', ['faculty_id', 'Faculty ID']],
  ['name', ['Name', 'faculty_name', 'Faculty Name']],
  ['designation', ['Designation']],
  ['email', ['Mail_Id', 'Email', 'email']],
  ['assigned_students', ['assigned_students', 'Assigned Students']],
];
for (const [label, aliases] of facultyChecks) {
  if (!hasAnyCol(facultySheet.cols, aliases)) {
    fail(`Faculty Excel (${facultySheet.sheetName}) missing column for "${label}". Found: ${facultySheet.cols.join(', ')}`);
  }
}

const studentChecks = [
  ['student_name', ['student_name', 'Student Name']],
  ['email', ['email', 'Email']],
  ['enrollment_number', ['enrollment_number', 'roll_number', 'Roll Number']],
  ['bucket', ['bucket', 'Bucket']],
  ['faculty', ['faculty', 'Faculty']],
  ['faculty_id', ['faculty_id', 'Faculty ID']],
];
for (const [label, aliases] of studentChecks) {
  if (!hasAnyCol(studentsSheet.cols, aliases)) {
    fail(`Students Excel (${studentsSheet.sheetName}) missing column for "${label}". Found: ${studentsSheet.cols.join(', ')}`);
  }
}

report.faculty.read = facultySheet.rows.length;
report.students.read = studentsSheet.rows.length;

// Validate Faculty uniqueness & required fields
const facultyById = new Map();
const seenFacultyEmails = new Set();
for (let i = 0; i < facultySheet.rows.length; i++) {
  const r = facultySheet.rows[i];
  const fid = pickCol(r, ['faculty_id', 'Faculty ID']).toUpperCase();
  const name = pickCol(r, ['Name', 'faculty_name', 'Faculty Name']);
  const email = pickCol(r, ['Mail_Id', 'Email', 'email']).toLowerCase();
  const designation = pickCol(r, ['Designation']);
  const csvFaculty = pickCol(r, ['csv_faculty']);
  const expectedCount = Number(pickCol(r, ['assigned_students', 'Assigned Students'])) || 0;

  if (!fid || !name || !email) {
    report.faculty.failed++;
    report.faculty.errors.push(`Row ${i + 2}: missing Faculty ID, Name, or Email`);
    continue;
  }
  if (!email.includes('@')) {
    report.faculty.failed++;
    report.faculty.errors.push(`Row ${i + 2}: invalid email "${email}" for ${fid}`);
    continue;
  }
  if (facultyById.has(fid)) report.duplicateFacultyIds.push(fid);
  if (seenFacultyEmails.has(email)) report.duplicateEmails.push(email);
  seenFacultyEmails.add(email);
  report.expectedByFacultyFile[fid] = expectedCount;
  facultyById.set(fid, {
    faculty_id: fid,
    faculty_name: name,
    email,
    designation,
    csv_faculty: csvFaculty,
    expected_student_count: expectedCount,
  });
}

// Validate Student uniqueness, required fields & reviewer references
const seenRolls = new Set();
const seenStuEmails = new Set();
const cleanStudents = [];
const aliasesByFid = new Map();

for (let i = 0; i < studentsSheet.rows.length; i++) {
  const r = studentsSheet.rows[i];
  const name = pickCol(r, ['student_name', 'Student Name']);
  const email = pickCol(r, ['email', 'Email']).toLowerCase();
  const roll = pickCol(r, ['enrollment_number', 'roll_number', 'Roll Number']); // strictly TEXT
  const bucket = pickCol(r, ['bucket', 'Bucket']);
  const csvAlias = pickCol(r, ['faculty', 'Faculty']);
  const fid = pickCol(r, ['faculty_id', 'Faculty ID']).toUpperCase();

  if (!name || !email || !roll || !fid) {
    report.students.failed++;
    report.students.errors.push(`Row ${i + 2}: missing required field (${roll || 'no roll'})`);
    continue;
  }
  if (!email.includes('@')) {
    report.students.failed++;
    report.students.errors.push(`Row ${i + 2}: invalid email "${email}" for ${roll}`);
    continue;
  }
  if (seenRolls.has(roll)) report.duplicateRolls.push(roll);
  if (seenStuEmails.has(email) || seenFacultyEmails.has(email)) report.duplicateEmails.push(email);
  seenRolls.add(roll);
  seenStuEmails.add(email);

  if (!facultyById.has(fid)) {
    report.unmatchedStudents.push(`${roll} -> ${fid}`);
  }
  if (csvAlias) {
    if (!aliasesByFid.has(fid)) aliasesByFid.set(fid, new Set());
    aliasesByFid.get(fid).add(csvAlias);
  }
  report.countsByFaculty[fid] = (report.countsByFaculty[fid] || 0) + 1;
  cleanStudents.push({ student_name: name, email, roll_number: roll, bucket, faculty_id: fid, source_order: i + 1 });
}

// Fill csv_faculty alias from Students sheet when Faculty sheet omits it
for (const [fid, fac] of facultyById.entries()) {
  const aliases = Array.from(aliasesByFid.get(fid) || []);
  report.facultyAliases[fid] = aliases;
  if (!fac.csv_faculty && aliases.length > 0) {
    fac.csv_faculty = aliases[0];
  }
  const actual = report.countsByFaculty[fid] || 0;
  if (fac.expected_student_count && actual !== fac.expected_student_count) {
    report.countMismatches.push(`${fid}: actual ${actual} vs faculty sheet ${fac.expected_student_count}`);
  }
  if (EXPECTED_COUNTS[fid] && actual !== EXPECTED_COUNTS[fid]) {
    report.countMismatches.push(`${fid}: actual ${actual} vs expected ${EXPECTED_COUNTS[fid]}`);
  }
}

const hasValidationErrors =
  report.faculty.read !== EXPECTED_TOTAL_REVIEWERS ||
  report.students.read !== EXPECTED_TOTAL_STUDENTS ||
  report.duplicateFacultyIds.length > 0 ||
  report.duplicateRolls.length > 0 ||
  report.duplicateEmails.length > 0 ||
  report.unmatchedStudents.length > 0 ||
  report.countMismatches.length > 0 ||
  report.faculty.failed > 0 ||
  report.students.failed > 0;

if (DRY_RUN) {
  console.log('\n=== DRY RUN VERIFICATION REPORT ===');
  console.log(`Faculty columns found:  ${facultySheet.cols.join(', ')}`);
  console.log(`Student columns found:  ${studentsSheet.cols.join(', ')}`);
  console.log(`Reviewers read:         ${report.faculty.read} (expected ${EXPECTED_TOTAL_REVIEWERS})`);
  console.log(`Students read:          ${report.students.read} (expected ${EXPECTED_TOTAL_STUDENTS})`);
  console.log('Counts by faculty_id:  ', report.countsByFaculty);
  console.log('Faculty sheet counts:  ', report.expectedByFacultyFile);
  console.log('Expected counts:       ', EXPECTED_COUNTS);
  console.log('Student sheet aliases: ', report.facultyAliases);
  console.log('Duplicate faculty IDs: ', report.duplicateFacultyIds.length);
  console.log('Duplicate roll numbers:', report.duplicateRolls.length);
  console.log('Duplicate emails:      ', report.duplicateEmails.length);
  console.log('Unmatched faculty refs:', report.unmatchedStudents.length);
  console.log('Count mismatches:      ', report.countMismatches.length);
  if (hasValidationErrors) {
    console.error('\n[FAIL] Validation errors detected:', JSON.stringify(report, null, 2));
    process.exit(1);
  }
  console.log('\n[PASS] Dry run validation passed cleanly. Zero records written.\n');
  process.exit(0);
}

if (hasValidationErrors) {
  console.error('\n[FAIL] Pre-import validation failed. Aborting before writing to Supabase:', JSON.stringify(report, null, 2));
  process.exit(1);
}

// 2. Live Supabase Import & Auth Provisioning
const supabaseUrl = process.env.SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
if (!supabaseUrl || !serviceRoleKey) {
  fail('Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in your shell environment before running live import.');
}

const admin = createClient(supabaseUrl, serviceRoleKey, {
  auth: { autoRefreshToken: false, persistSession: false },
});

// Pre-fetch existing auth users map (email -> id) to avoid duplicate Auth accounts
const authUsersByEmail = new Map();
let page = 1;
while (true) {
  const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
  if (error) fail(`Failed to list auth users: ${error.message}`);
  for (const u of data.users) {
    if (u.email) authUsersByEmail.set(u.email.toLowerCase(), u.id);
  }
  if (data.users.length < 200) break;
  page++;
}

async function ensureAuthUser(email, fullName, role) {
  const existingId = authUsersByEmail.get(email.toLowerCase());
  if (existingId) return { id: existingId, created: false };

  const { data, error } = await admin.auth.admin.createUser({
    email: email.toLowerCase(),
    password: DEFAULT_TEMP_PASSWORD,
    email_confirm: true,
    user_metadata: { role, full_name: fullName },
  });
  if (error) throw new Error(`Auth create failed for ${email}: ${error.message}`);
  authUsersByEmail.set(email.toLowerCase(), data.user.id);
  return { id: data.user.id, created: true };
}

// Import Faculties FIRST
const reviewerUuidByFacultyId = new Map();
for (const fac of facultyById.values()) {
  try {
    const authRes = await ensureAuthUser(fac.email, fac.faculty_name, 'reviewer');
    const { error: profErr } = await admin.from('profiles').upsert(
      {
        auth_user_id: authRes.id,
        role: 'reviewer',
        full_name: fac.faculty_name,
        email: fac.email,
        department: 'Information Technology',
        account_status: 'active',
        ...(authRes.created ? { must_change_password: true } : {}),
      },
      { onConflict: 'email' }
    );
    if (profErr) throw profErr;

    const { data: existingRev } = await admin
      .from('reviewers')
      .select('id')
      .eq('faculty_id', fac.faculty_id)
      .maybeSingle();

    const { data: savedRev, error: revErr } = await admin
      .from('reviewers')
      .upsert(
        {
          auth_user_id: authRes.id,
          faculty_id: fac.faculty_id,
          faculty_name: fac.faculty_name,
          email: fac.email,
          designation: fac.designation,
          department: 'Information Technology',
          csv_faculty: fac.csv_faculty,
          expected_student_count: fac.expected_student_count,
          account_status: 'active',
          ...(authRes.created ? { must_change_password: true } : {}),
        },
        { onConflict: 'faculty_id' }
      )
      .select('id')
      .single();

    if (revErr) throw revErr;
    reviewerUuidByFacultyId.set(fac.faculty_id, savedRev.id);
    if (existingRev) report.faculty.updated++;
    else report.faculty.imported++;
    if (!authRes.created) report.faculty.existing++;
  } catch (err) {
    report.faculty.failed++;
    report.faculty.errors.push(`${fac.faculty_id}: ${err.message}`);
  }
}

// Import Students SECOND
for (const stu of cleanStudents) {
  try {
    const reviewerId = reviewerUuidByFacultyId.get(stu.faculty_id);
    if (!reviewerId) throw new Error(`Missing reviewer UUID for ${stu.faculty_id}`);

    const authRes = await ensureAuthUser(stu.email, stu.student_name, 'student');
    const { data: existingProf } = await admin
      .from('profiles')
      .select('id, role')
      .eq('email', stu.email)
      .maybeSingle();

    // Never downgrade an existing admin profile to student (e.g., if admin is also enrolled as a student)
    if (!existingProf || existingProf.role !== 'admin') {
      const { error: profErr } = await admin.from('profiles').upsert(
        {
          auth_user_id: authRes.id,
          role: 'student',
          full_name: stu.student_name,
          email: stu.email,
          department: 'Information Technology',
          account_status: 'active',
          ...(authRes.created ? { must_change_password: true } : {}),
        },
        { onConflict: 'email' }
      );
      if (profErr) throw profErr;
    }

    const { data: existingStu } = await admin
      .from('students')
      .select('id')
      .eq('roll_number', stu.roll_number)
      .maybeSingle();

    const { error: stuErr } = await admin.from('students').upsert(
      {
        auth_user_id: authRes.id,
        student_name: stu.student_name,
        roll_number: stu.roll_number,
        email: stu.email,
        bucket: stu.bucket,
        reviewer_id: reviewerId,
        department: 'Information Technology',
        semester: 6,
        source_order: stu.source_order,
        account_status: 'active',
        ...(authRes.created ? { must_change_password: true } : {}),
      },
      { onConflict: 'roll_number' }
    );
    if (stuErr) throw stuErr;
    if (existingStu) report.students.updated++;
    else report.students.imported++;
    if (!authRes.created) report.students.existing++;
  } catch (err) {
    report.students.failed++;
    report.students.errors.push(`${stu.roll_number}: ${err.message}`);
  }
}

// Final Verification Query
const { count: dbStudentCount } = await admin.from('students').select('*', { count: 'exact', head: true });
const { count: dbReviewerCount } = await admin.from('reviewers').select('*', { count: 'exact', head: true });
const { count: dbUnassigned } = await admin.from('students').select('*', { count: 'exact', head: true }).is('reviewer_id', null);

console.log('\n=== FINAL SUPABASE IMPORT REPORT ===');
console.log(JSON.stringify(report, null, 2));
console.log(`\nDB Verification: students=${dbStudentCount}, reviewers=${dbReviewerCount}, unassigned=${dbUnassigned}`);

const ok =
  dbStudentCount === EXPECTED_TOTAL_STUDENTS &&
  dbReviewerCount === EXPECTED_TOTAL_REVIEWERS &&
  dbUnassigned === 0 &&
  report.faculty.failed === 0 &&
  report.students.failed === 0 &&
  report.duplicateRolls.length === 0 &&
  report.duplicateFacultyIds.length === 0 &&
  report.unmatchedStudents.length === 0;

if (!ok) {
  console.error('\n[FAIL] Post-import verification did NOT meet all expected thresholds.');
  process.exit(1);
}

console.log('\n[SUCCESS] All 315 students and 5 reviewers verified with zero duplicates and zero unmatched assignments!\n');
