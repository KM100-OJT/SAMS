# KM100 Diploma Student QR Attendance & Roll-Call System

**Organization:** KM100 Skills & Training Center, Inc.  
**Stack:** React + Vite + Tailwind CSS (`frontend/`) · Supabase (PostgreSQL 17, Auth, RLS, Realtime & Edge Functions in `supabase/`)

## Key Features

- **Role-Based Auth & Approvals (`admin` & `instructor`):**
  - First-Time Admin Bootstrap via Supabase Edge Function (`public-auth`) when 0 approved admins exist
  - Instructor registration (`role = 'instructor'`, `approval_status = 'pending'`) with Admin approval, rejection, course assignment, and active/inactive toggle
  - Privileged Admin staff management (`admin-staff` Edge Function) for creating admins, deleting accounts (with Primary Admin protection), and resetting staff passwords
  - Password reset via Supabase Auth recovery links
- **7 Preloaded 3-Year Diploma Programs:** `DROT`, `DCAT`, `DHT`, `DTT`, `DEET`, `DECET`, `DCET` across `1st Year`, `2nd Year`, `3rd Year` and custom Batches/Sections.
- **QR & NFC Badges, Live Multi-Camera Scan-In & Roll Call:** `KM100-STU-xxx` codes, unique `KM100QR-*` security tokens, CR80 printable passes, 1000×1000 PNG badges, anti-duplicate scan checks, and session finalize/reopen.
- **`Asia/Manila` Training Hours (`Xh Ym`), Realtime Sync & Exports:** Live Supabase Realtime updates across sessions and attendance, plus Excel (`.xlsx`) and CSV exports.

## Setup

1. **Configure Supabase Environment Variables:**
   - Copy `frontend/.env.example` to `frontend/.env` and set your Supabase project URL and publishable key:
     ```env
     VITE_SUPABASE_URL=https://<your-project-ref>.supabase.co
     VITE_SUPABASE_PUBLISHABLE_KEY=<your-publishable-key>
     ```

2. **Database Schema & Edge Functions:**
   - The PostgreSQL schema, triggers, and Row-Level Security (RLS) policies live in [`supabase/migrations/20261228000000_initial_km100_schema.sql`](./supabase/migrations/20261228000000_initial_km100_schema.sql).
   - Edge Functions live in [`supabase/functions/public-auth`](./supabase/functions/public-auth/index.ts) and [`supabase/functions/admin-staff`](./supabase/functions/admin-staff/index.ts).

3. **Install Dependencies & Run Locally:**
   ```bash
   npm --prefix frontend install
   npm run dev
   ```

4. **Build & Test:**
   ```bash
   npm run build
   npm test
   ```
