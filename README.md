# REC Design Thinking and Innovation Project Portal (GE23627)

**Institution:** Rajalakshmi Engineering College  
**Department:** Information Technology  
**Subject:** Design Thinking and Innovation (`GE23627`) · **Semester:** 6 · **Academic Year:** 2026–2027  
**Stack:** React 18 · TypeScript · Vite · Tailwind CSS · Lucide React · Supabase (PostgreSQL, Auth, Storage, RLS, Realtime, Edge Functions)

---

## Architecture Highlights

- **Zero Mock Data:** All production pages fetch live Supabase PostgreSQL rows under Row Level Security (RLS). `src/data/demoSeed.ts` and `src/services/pdfStore.ts` have been completely removed.
- **Identifier-Based Login:** Students can sign in with **institutional email or roll number**, reviewers with **institutional email or Faculty ID (`IT001`–`IT005`)**, and admin with configured email/password. Resolution runs server-side in the `resolve-login` Edge Function with rate limiting and a generic `"Invalid login ID or password."` error to prevent account enumeration.
- **Mandatory First-Login Password Change:** Imported accounts start with `must_change_password = true` and temporary password `Rec@2027`. Users cannot access any dashboard until replacing it.
- **Decoupled Team & Project Formation:** Teams are created with **Team Name only** → unique 6-char Team ID (atomic RPC `create_team`). Projects are created separately with Title, Description, and Abstract → unique Final Project ID `DTI-2027-XXX` (RPC `create_project_for_team`).
- **Exact Marks Rubric & Required Files:**
  - **0th Review (Max 25 combined):** `Novelty` · `Abstract` · `SDG`
  - **1st / 2nd / 3rd Reviews (Max 50 — 10 each):** `Feasibility` · `Proposed Methodology` · `Background` · `Literature Survey` · `Reference Paper`
  - Reviewers can configure required upload documents per stage inside **Mark Entry** and save Draft marks before publishing individually or via atomic bulk publish (`bulk_publish_stage_marks`).
- **Common Review Schedules:** One draft/published schedule per reviewer & stage visible to all assigned students.
- **Meetings Removed:** All meeting routes, nav items, and tables are removed.

---

## Environment Variables

`.env` is already configured with your frontend publishable Supabase credentials (never commit `service_role` keys to `.env` or frontend code):

```env
VITE_SUPABASE_URL=https://qkhhmazxkrshoiuzgyix.supabase.co
VITE_SUPABASE_ANON_KEY=sb_publishable_VbJWouKFOHD5vqgJ1nhBwA_liD9l2Jp
```

---

## Setup & Deployment Steps

### 1. Run Database Migration & Structural Seed
In the **Supabase Dashboard → SQL Editor** (or via `supabase db push`):
1. Execute `supabase/migrations/001_initial_schema.sql` (21 tables, `TEXT` `roll_number`, explicit mixed-reviewer team rule `reviewer_can_access_team()`, atomic RPCs, RLS policies, private `review-documents` Storage bucket, Realtime publication).
2. Execute `supabase/seed.sql` (seeds 4 `review_stages`, 18 `evaluation_criteria` rows, and `portal_settings` — **zero** mock students/faculty/marks).

### 2. Deploy Server-Side Edge Functions
Using the Supabase CLI:
```bash
supabase login
supabase link --project-ref qkhhmazxkrshoiuzgyix
supabase functions deploy resolve-login
supabase functions deploy admin-manage-users
```

### 3. Create the Initial Admin Account
In **Supabase Dashboard → Authentication → Users**, create your admin user (Auto Confirm User = enabled). Then insert its `profiles` row in SQL Editor:
```sql
INSERT INTO public.profiles (auth_user_id, role, full_name, email, department, account_status, must_change_password)
VALUES ('<ADMIN_AUTH_USER_UUID>', 'admin', 'DTI Coordinator', '<ADMIN_EMAIL>', 'Information Technology', 'active', FALSE);
```

### 4. Place Both Excel Files & Run the Idempotent Import Script
- `data/DTI_GE23627_Students.xlsx` (**already placed & validated**: 315 students, 0 duplicates, `IT001`=50, `IT002`=70, `IT003`=55, `IT004`=70, `IT005`=70)
- `data/DTI_GE23627_Faculty.xlsx` (**required** — columns: `faculty_id`, `S.NO`, `Name`, `Designation`, `Mail_Id`, `csv_faculty`, `assigned_students`)

Run a dry-run validation first (does not modify Supabase):
```bash
npm run import:dti:dry
```

Then run the live import with your **server-side** `SUPABASE_SERVICE_ROLE_KEY` in your shell only (never put it in `.env`):
```bash
export SUPABASE_URL="https://qkhhmazxkrshoiuzgyix.supabase.co"
export SUPABASE_SERVICE_ROLE_KEY="<YOUR_SERVICE_ROLE_KEY>"
npm run import:dti
```

The script verifies:
- 5 reviewers imported first (`IT001`–`IT005`)
- 315 students imported second (`roll_number` strictly stored as `TEXT`)
- 315 valid reviewer assignments, 0 duplicate roll numbers, 0 duplicate faculty IDs, 0 duplicate emails, 0 unmatched reviewer references
- Supabase Auth accounts provisioned with temporary password `Rec@2027` and `must_change_password = true` (no plaintext passwords stored in any table or log)

### 5. Local Development & Production Build
```bash
npm install
npm run dev
npm run typecheck
npm run build
```
