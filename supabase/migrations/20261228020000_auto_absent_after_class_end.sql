-- ============================================================================
-- Automatically mark unscanned Active students Absent and finalize open
-- class sessions 15 minutes after end_time (Asia/Manila).
-- ============================================================================

create extension if not exists pg_cron with schema pg_catalog;

alter table public.class_sessions
  add column if not exists auto_absent_processed boolean not null default false;

create index if not exists idx_class_sessions_open_auto_absent
  on public.class_sessions (session_date)
  where status = 'open' and auto_absent_processed = false;

-- Internal background worker (called by pg_cron every minute)
create or replace function private.auto_finalize_expired_sessions()
returns integer
language plpgsql
set search_path = ''
as $$
declare
  v_session record;
  v_count integer := 0;
begin
  for v_session in
    select cs.id, cs.program_code, cs.year_level, cs.batch_section, cs.instructor_id
    from public.class_sessions cs
    where cs.status = 'open'
      and cs.auto_absent_processed = false
      and cs.end_time is not null
      and cs.end_time ~ '^\d{2}:\d{2}(:\d{2})?$'
      and now() >= (
        ((cs.session_date::text || ' ' || cs.end_time)::timestamp at time zone 'Asia/Manila')
        + interval '15 minutes'
      )
  loop
    insert into public.session_attendance (
      session_id,
      student_id,
      status,
      scan_method,
      scanned_at,
      remarks,
      training_minutes,
      recorded_by
    )
    select
      v_session.id,
      st.id,
      'Absent',
      'roll_call',
      null,
      '',
      0,
      v_session.instructor_id
    from public.students st
    where st.status = 'Active'
      and st.program_code = v_session.program_code
      and st.year_level = v_session.year_level
      and st.batch_section = v_session.batch_section
    on conflict (session_id, student_id) do nothing;

    update public.class_sessions
    set status = 'finalized',
        finalized_at = now(),
        auto_absent_processed = true
    where id = v_session.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

-- On-demand RPC for authenticated staff (SECURITY INVOKER so RLS applies)
create or replace function public.auto_finalize_expired_sessions()
returns integer
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_session record;
  v_count integer := 0;
begin
  for v_session in
    select cs.id, cs.program_code, cs.year_level, cs.batch_section, cs.instructor_id
    from public.class_sessions cs
    where cs.status = 'open'
      and cs.auto_absent_processed = false
      and cs.end_time is not null
      and cs.end_time ~ '^\d{2}:\d{2}(:\d{2})?$'
      and now() >= (
        ((cs.session_date::text || ' ' || cs.end_time)::timestamp at time zone 'Asia/Manila')
        + interval '15 minutes'
      )
  loop
    insert into public.session_attendance (
      session_id,
      student_id,
      status,
      scan_method,
      scanned_at,
      remarks,
      training_minutes,
      recorded_by
    )
    select
      v_session.id,
      st.id,
      'Absent',
      'roll_call',
      null,
      '',
      0,
      coalesce((select auth.uid()), v_session.instructor_id)
    from public.students st
    where st.status = 'Active'
      and st.program_code = v_session.program_code
      and st.year_level = v_session.year_level
      and st.batch_section = v_session.batch_section
    on conflict (session_id, student_id) do nothing;

    update public.class_sessions
    set status = 'finalized',
        finalized_at = now(),
        auto_absent_processed = true
    where id = v_session.id;

    v_count := v_count + 1;
  end loop;

  return v_count;
end;
$$;

grant execute on function public.auto_finalize_expired_sessions() to authenticated;

-- Schedule pg_cron to run every minute
do $$
declare
  v_job_id bigint;
begin
  select jobid into v_job_id
  from cron.job
  where jobname = 'km100-auto-absent-after-class-end'
  limit 1;

  if v_job_id is not null then
    perform cron.unschedule(v_job_id);
  end if;

  perform cron.schedule(
    'km100-auto-absent-after-class-end',
    '* * * * *',
    'select private.auto_finalize_expired_sessions();'
  );
end;
$$;

-- Run immediately for any already-expired open sessions
select private.auto_finalize_expired_sessions();
