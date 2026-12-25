-- =============================================================================
-- Let the mobile app load courses again after migration 008.
-- Run after 008, at any point (before going live). Safe to re-run. Keeps all rows.
--
-- The primary key (student_id, course_id) made the API treat this table as a
-- second link between courses and profiles, so the app's course query
-- ("teacher:profiles(*)") was refused as ambiguous (PGRST201).
-- A separate id avoids that, including for apps already installed.
-- New databases get this from 008 directly; this file repairs those where an
-- earlier version of 008 has already run.
-- =============================================================================

do $$
declare v_pk text;
begin
  if to_regclass('public.student_course_progress') is null then
    raise exception 'Run migration 008 first';
  end if;

  alter table public.student_course_progress
    add column if not exists id uuid not null default gen_random_uuid();

  select conname into v_pk from pg_constraint
  where conrelid = 'public.student_course_progress'::regclass
    and contype = 'p' and array_length(conkey, 1) > 1;

  if v_pk is not null then
    execute format('alter table public.student_course_progress drop constraint %I', v_pk);
    alter table public.student_course_progress add primary key (id);
  end if;

  -- Still one row per student and course; the backoffice saves rely on it.
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.student_course_progress'::regclass
      and conname = 'student_course_progress_student_course_key'
  ) then
    alter table public.student_course_progress
      add constraint student_course_progress_student_course_key unique (student_id, course_id);
  end if;
end $$;

notify pgrst, 'reload schema';
