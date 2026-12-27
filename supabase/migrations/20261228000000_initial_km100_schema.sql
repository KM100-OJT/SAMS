-- ============================================================================
-- KM100 Diploma Student QR Attendance & Roll-Call System
-- Supabase PostgreSQL 17 Schema, Triggers, Helper Functions & RLS Policies
-- ============================================================================

create extension if not exists pgcrypto with schema extensions;

create schema if not exists private;
grant usage on schema private to authenticated;

-- ----------------------------------------------------------------------------
-- 1. DIPLOMA PROGRAMS (7 preloaded 3-year courses)
-- ----------------------------------------------------------------------------
create table if not exists public.diploma_programs (
  code text primary key,
  name text not null,
  department text not null,
  years smallint not null default 3 check (years > 0),
  description text,
  accent_color text not null default '#2563eb',
  created_at timestamptz not null default now()
);

insert into public.diploma_programs (code, name, department, years, description, accent_color) values
  ('DROT',  'Diploma in Restaurant Operations Technology',   'Hospitality & Culinary',  3, 'Food & beverage service, dining room supervision, POS & restaurant management.', '#d97706'),
  ('DCAT',  'Diploma in Culinary Arts Technology',           'Hospitality & Culinary',  3, 'Commercial kitchen production, pastry, food safety, and culinary operations.',   '#dc2626'),
  ('DHT',   'Diploma in Hospitality Technology',             'Hospitality & Culinary',  3, 'Front office, housekeeping operations, guest experience, and hotel systems.',    '#0284c7'),
  ('DTT',   'Diploma in Tourism Technology',                 'Hospitality & Culinary',  3, 'Travel operations, tour guiding, destination marketing, and booking platforms.', '#0d9488'),
  ('DEET',  'Diploma in Electrical Engineering Technology',  'Engineering & Computing', 3, 'Industrial wiring, motor controls, power distribution, and electrical safety.',  '#eab308'),
  ('DECET', 'Diploma in Electronics Engineering Technology', 'Engineering & Computing', 3, 'Analog/digital electronics, PCB diagnostics, instrumentation, and automation.',  '#7c3aed'),
  ('DCET',  'Diploma in Computer Engineering Technology',    'Engineering & Computing', 3, 'Computer hardware, networking, embedded microcontrollers, and software systems.','#2563eb')
on conflict (code) do update set
  name = excluded.name,
  department = excluded.department,
  years = excluded.years,
  description = excluded.description,
  accent_color = excluded.accent_color;

-- ----------------------------------------------------------------------------
-- 2. STAFF PROFILES (1-to-1 with auth.users)
-- ----------------------------------------------------------------------------
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  email text not null unique,
  full_name text not null,
  role text not null default 'instructor' check (role in ('admin', 'instructor')),
  approval_status text not null default 'pending' check (approval_status in ('pending', 'approved', 'rejected')),
  is_active boolean not null default true,
  department text default 'Academic Operations',
  photo_url text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_profiles_role_status
  on public.profiles (role, approval_status, is_active);

-- ----------------------------------------------------------------------------
-- 3. INSTRUCTOR ASSIGNED DIPLOMA PROGRAMS
-- ----------------------------------------------------------------------------
create table if not exists public.instructor_courses (
  user_id uuid not null references public.profiles(id) on delete cascade,
  program_code text not null references public.diploma_programs(code) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, program_code)
);

create index if not exists idx_instructor_courses_program
  on public.instructor_courses (program_code);

-- ----------------------------------------------------------------------------
-- 4. BATCHES / SECTIONS
-- ----------------------------------------------------------------------------
create table if not exists public.batches (
  name text primary key,
  created_at timestamptz not null default now()
);

insert into public.batches (name) values
  ('Section A'),
  ('Section B'),
  ('Section C')
on conflict (name) do nothing;

-- ----------------------------------------------------------------------------
-- 5. DIPLOMA STUDENTS
-- ----------------------------------------------------------------------------
create sequence if not exists public.student_code_seq start with 1 increment by 1;

create table if not exists public.students (
  id uuid primary key default gen_random_uuid(),
  student_code text not null unique,
  qr_token text not null unique,
  nfc_uid text unique,
  full_name text not null,
  program_code text not null references public.diploma_programs(code) on update cascade,
  year_level text not null check (year_level in ('1st Year', '2nd Year', '3rd Year')),
  batch_section text not null,
  status text not null default 'Active' check (status in ('Active', 'Inactive')),
  photo_url text,
  email text,
  contact_number text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_students_cohort
  on public.students (program_code, year_level, batch_section);
create index if not exists idx_students_status
  on public.students (status);
create index if not exists idx_students_nfc_uid_upper
  on public.students (upper(nfc_uid))
  where nfc_uid is not null;

-- ----------------------------------------------------------------------------
-- 6. CLASS SESSIONS
-- ----------------------------------------------------------------------------
create table if not exists public.class_sessions (
  id uuid primary key default gen_random_uuid(),
  session_date date not null,
  schedule_days text[] not null default '{}',
  program_code text not null references public.diploma_programs(code) on update cascade,
  year_level text not null check (year_level in ('1st Year', '2nd Year', '3rd Year')),
  batch_section text not null,
  subject_title text not null,
  start_time text,
  end_time text,
  grace_minutes integer not null default 15 check (grace_minutes >= 0),
  duration_minutes integer not null default 180 check (duration_minutes > 0),
  instructor_id uuid references public.profiles(id) on delete set null,
  instructor_name text not null,
  status text not null default 'open' check (status in ('open', 'finalized')),
  finalized_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_class_sessions_date
  on public.class_sessions (session_date desc);
create index if not exists idx_class_sessions_cohort
  on public.class_sessions (program_code, year_level, batch_section);
create index if not exists idx_class_sessions_instructor
  on public.class_sessions (instructor_id);

-- ----------------------------------------------------------------------------
-- 7. SESSION ATTENDANCE
-- ----------------------------------------------------------------------------
create table if not exists public.session_attendance (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.class_sessions(id) on delete cascade,
  student_id uuid not null references public.students(id) on delete cascade,
  status text not null check (status in ('Present', 'Late', 'Absent', 'Excused')),
  scan_method text not null default 'roll_call' check (scan_method in ('qr', 'nfc', 'manual_code', 'roll_call')),
  scanned_at timestamptz,
  remarks text not null default '',
  training_minutes integer not null default 0 check (training_minutes >= 0),
  recorded_by uuid references public.profiles(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint uq_session_student unique (session_id, student_id)
);

create index if not exists idx_session_attendance_student
  on public.session_attendance (student_id);
create index if not exists idx_session_attendance_scanned_at
  on public.session_attendance (scanned_at);
create index if not exists idx_session_attendance_recorded_by
  on public.session_attendance (recorded_by);

-- ----------------------------------------------------------------------------
-- 8. TRIGGERS & PRIVATE AUTHORIZATION HELPERS
-- ----------------------------------------------------------------------------
create or replace function private.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

drop trigger if exists trg_profiles_updated_at on public.profiles;
create trigger trg_profiles_updated_at
  before update on public.profiles
  for each row execute function private.set_updated_at();

drop trigger if exists trg_students_updated_at on public.students;
create trigger trg_students_updated_at
  before update on public.students
  for each row execute function private.set_updated_at();

drop trigger if exists trg_class_sessions_updated_at on public.class_sessions;
create trigger trg_class_sessions_updated_at
  before update on public.class_sessions
  for each row execute function private.set_updated_at();

drop trigger if exists trg_session_attendance_updated_at on public.session_attendance;
create trigger trg_session_attendance_updated_at
  before update on public.session_attendance
  for each row execute function private.set_updated_at();

create or replace function private.assign_student_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.student_code is null or btrim(new.student_code) = '' then
    new.student_code := 'KM100-STU-' || lpad(nextval('public.student_code_seq')::text, 3, '0');
  end if;
  if new.qr_token is null or btrim(new.qr_token) = '' then
    new.qr_token := 'KM100QR-' || upper(encode(extensions.gen_random_bytes(8), 'hex'));
  end if;
  if new.nfc_uid is not null then
    new.nfc_uid := nullif(upper(btrim(new.nfc_uid)), '');
  end if;
  return new;
end;
$$;

drop trigger if exists trg_students_defaults on public.students;
create trigger trg_students_defaults
  before insert on public.students
  for each row execute function private.assign_student_defaults();

create or replace function private.is_approved_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.role = 'admin'
      and p.approval_status = 'approved'
      and p.is_active = true
  );
$$;

create or replace function private.is_approved_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    where p.id = (select auth.uid())
      and p.approval_status = 'approved'
      and p.is_active = true
  );
$$;

create or replace function private.is_assigned_to_program(p_program_code text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles p
    join public.instructor_courses ic on ic.user_id = p.id
    where p.id = (select auth.uid())
      and p.role = 'instructor'
      and p.approval_status = 'approved'
      and p.is_active = true
      and ic.program_code = p_program_code
  );
$$;

grant execute on function private.is_approved_admin() to authenticated;
grant execute on function private.is_approved_staff() to authenticated;
grant execute on function private.is_assigned_to_program(text) to authenticated;

create or replace function private.protect_profile_privilege_columns()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if current_setting('role', true) = 'service_role' or private.is_approved_admin() then
    return new;
  end if;

  if new.role is distinct from old.role
     or new.approval_status is distinct from old.approval_status
     or new.is_active is distinct from old.is_active
     or new.email is distinct from old.email then
    raise exception 'Only an approved Admin can change role, approval status, active state, or email.';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_protect_privileges on public.profiles;
create trigger trg_profiles_protect_privileges
  before update on public.profiles
  for each row execute function private.protect_profile_privilege_columns();

create or replace function public.rename_batch_section(old_name text, new_name text)
returns void
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_old text := btrim(coalesce(old_name, ''));
  v_new text := btrim(coalesce(new_name, ''));
begin
  if v_old = '' or v_new = '' or v_old = v_new then
    return;
  end if;

  insert into public.batches (name) values (v_new) on conflict (name) do nothing;
  update public.students set batch_section = v_new where batch_section = v_old;
  update public.class_sessions set batch_section = v_new where batch_section = v_old;
  delete from public.batches where name = v_old;
end;
$$;

grant execute on function public.rename_batch_section(text, text) to authenticated;

-- ----------------------------------------------------------------------------
-- 9. ROW LEVEL SECURITY (RLS) POLICIES
-- ----------------------------------------------------------------------------
alter table public.diploma_programs enable row level security;
alter table public.profiles enable row level security;
alter table public.instructor_courses enable row level security;
alter table public.batches enable row level security;
alter table public.students enable row level security;
alter table public.class_sessions enable row level security;
alter table public.session_attendance enable row level security;

create policy "diploma_programs_select_authenticated"
  on public.diploma_programs for select
  to authenticated
  using (true);

create policy "diploma_programs_admin_insert"
  on public.diploma_programs for insert
  to authenticated
  with check (private.is_approved_admin());

create policy "diploma_programs_admin_update"
  on public.diploma_programs for update
  to authenticated
  using (private.is_approved_admin())
  with check (private.is_approved_admin());

create policy "diploma_programs_admin_delete"
  on public.diploma_programs for delete
  to authenticated
  using (private.is_approved_admin());

create policy "profiles_select_own_or_admin"
  on public.profiles for select
  to authenticated
  using (id = (select auth.uid()) or private.is_approved_admin());

create policy "profiles_update_own_or_admin"
  on public.profiles for update
  to authenticated
  using (id = (select auth.uid()) or private.is_approved_admin())
  with check (id = (select auth.uid()) or private.is_approved_admin());

create policy "instructor_courses_select_own_or_admin"
  on public.instructor_courses for select
  to authenticated
  using (user_id = (select auth.uid()) or private.is_approved_admin());

create policy "instructor_courses_admin_insert"
  on public.instructor_courses for insert
  to authenticated
  with check (private.is_approved_admin());

create policy "instructor_courses_admin_delete"
  on public.instructor_courses for delete
  to authenticated
  using (private.is_approved_admin());

create policy "batches_select_staff"
  on public.batches for select
  to authenticated
  using (private.is_approved_staff());

create policy "batches_insert_staff"
  on public.batches for insert
  to authenticated
  with check (private.is_approved_staff());

create policy "batches_delete_admin"
  on public.batches for delete
  to authenticated
  using (private.is_approved_admin());

create policy "students_select_admin_or_assigned"
  on public.students for select
  to authenticated
  using (
    private.is_approved_admin()
    or private.is_assigned_to_program(program_code)
  );

create policy "students_insert_admin"
  on public.students for insert
  to authenticated
  with check (private.is_approved_admin());

create policy "students_update_admin"
  on public.students for update
  to authenticated
  using (private.is_approved_admin())
  with check (private.is_approved_admin());

create policy "students_delete_admin"
  on public.students for delete
  to authenticated
  using (private.is_approved_admin());

create policy "class_sessions_select_admin_or_instructor"
  on public.class_sessions for select
  to authenticated
  using (
    private.is_approved_admin()
    or (
      private.is_approved_staff()
      and (instructor_id = (select auth.uid()) or private.is_assigned_to_program(program_code))
    )
  );

create policy "class_sessions_insert_admin_or_instructor"
  on public.class_sessions for insert
  to authenticated
  with check (
    private.is_approved_admin()
    or (
      instructor_id = (select auth.uid())
      and private.is_assigned_to_program(program_code)
    )
  );

create policy "class_sessions_update_admin_or_instructor"
  on public.class_sessions for update
  to authenticated
  using (
    private.is_approved_admin()
    or (
      instructor_id = (select auth.uid())
      and private.is_assigned_to_program(program_code)
    )
  )
  with check (
    private.is_approved_admin()
    or (
      instructor_id = (select auth.uid())
      and private.is_assigned_to_program(program_code)
    )
  );

create policy "class_sessions_delete_admin_or_instructor"
  on public.class_sessions for delete
  to authenticated
  using (
    private.is_approved_admin()
    or (
      instructor_id = (select auth.uid())
      and private.is_assigned_to_program(program_code)
    )
  );

create policy "session_attendance_select_admin_or_instructor"
  on public.session_attendance for select
  to authenticated
  using (
    private.is_approved_admin()
    or exists (
      select 1
      from public.class_sessions cs
      where cs.id = session_attendance.session_id
        and (cs.instructor_id = (select auth.uid()) or private.is_assigned_to_program(cs.program_code))
    )
  );

create policy "session_attendance_insert_admin_or_instructor"
  on public.session_attendance for insert
  to authenticated
  with check (
    private.is_approved_admin()
    or exists (
      select 1
      from public.class_sessions cs
      where cs.id = session_attendance.session_id
        and cs.instructor_id = (select auth.uid())
        and private.is_assigned_to_program(cs.program_code)
    )
  );

create policy "session_attendance_update_admin_or_instructor"
  on public.session_attendance for update
  to authenticated
  using (
    private.is_approved_admin()
    or exists (
      select 1
      from public.class_sessions cs
      where cs.id = session_attendance.session_id
        and cs.instructor_id = (select auth.uid())
        and private.is_assigned_to_program(cs.program_code)
    )
  )
  with check (
    private.is_approved_admin()
    or exists (
      select 1
      from public.class_sessions cs
      where cs.id = session_attendance.session_id
        and cs.instructor_id = (select auth.uid())
        and private.is_assigned_to_program(cs.program_code)
    )
  );

create policy "session_attendance_delete_admin_or_instructor"
  on public.session_attendance for delete
  to authenticated
  using (
    private.is_approved_admin()
    or exists (
      select 1
      from public.class_sessions cs
      where cs.id = session_attendance.session_id
        and cs.instructor_id = (select auth.uid())
        and private.is_assigned_to_program(cs.program_code)
    )
  );

-- ----------------------------------------------------------------------------
-- 10. ENABLE SUPABASE REALTIME PUBLICATION
-- ----------------------------------------------------------------------------
alter publication supabase_realtime add table public.students;
alter publication supabase_realtime add table public.class_sessions;
alter publication supabase_realtime add table public.session_attendance;
alter publication supabase_realtime add table public.batches;
alter publication supabase_realtime add table public.profiles;
alter publication supabase_realtime add table public.instructor_courses;
