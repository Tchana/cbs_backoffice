-- =============================================================================
-- Close access gaps: self-awarded grades, open file buckets, payment
-- cancellation by teachers, other people's balances, library blocking.
-- Run after 008 and 009. Safe to re-run. Changes no existing data.
--
-- "as restrictive" policies are used where access is tightened: they apply on
-- top of every other policy, so they hold even if the live rules differ from
-- the repo.
-- =============================================================================

do $$
begin
  if to_regclass('public.student_registrations') is null
     or to_regprocedure('public.guard_profile_privileges()') is null then
    raise exception 'Run migrations 008 and 009 first';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Grades: whatever a student sends is ignored.
-- ---------------------------------------------------------------------------
create or replace function public.guard_student_answer()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated')
     and public.current_user_role() not in ('admin', 'teacher') then
    new.teacher_points := null;
    new.teacher_feedback := null;
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_student_answer on public.assignment_submission_answers;
create trigger trg_guard_student_answer
  before insert on public.assignment_submission_answers
  for each row execute function public.guard_student_answer();

-- Totals are computed from the answers, never supplied.
create or replace function public.guard_student_submission()
returns trigger language plpgsql set search_path = public as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated') then
    new.mcq_score_total := 0;
    new.open_score_total := null;
    new.final_score_total := null;
    new.submitted_at := now();
  end if;
  return new;
end $$;

drop trigger if exists trg_guard_student_submission on public.assignment_submissions;
create trigger trg_guard_student_submission
  before insert on public.assignment_submissions
  for each row execute function public.guard_student_submission();

-- ---------------------------------------------------------------------------
-- 2. Files: your own avatar; lesson files for staff; the rest for admins.
-- ---------------------------------------------------------------------------
create or replace function public.can_write_app_file(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_bucket = 'avatars' then
      coalesce(split_part(p_name, '/', 1) = auth.uid()::text, false)
      or public.current_user_role() = 'admin'
    when p_bucket = 'lesson-files' then
      public.current_user_role() in ('admin', 'teacher')
    when p_bucket in ('course-covers', 'book-covers', 'book-files', 'blog-images') then
      public.current_user_role() = 'admin'
    else true -- other buckets keep their own rules
  end;
$$;

drop policy if exists app_files_guard_insert on storage.objects;
create policy app_files_guard_insert on storage.objects
  as restrictive for insert to anon, authenticated
  with check (public.can_write_app_file(bucket_id, name));

drop policy if exists app_files_guard_update on storage.objects;
create policy app_files_guard_update on storage.objects
  as restrictive for update to anon, authenticated
  using (public.can_write_app_file(bucket_id, name))
  with check (public.can_write_app_file(bucket_id, name));

drop policy if exists app_files_guard_delete on storage.objects;
create policy app_files_guard_delete on storage.objects
  as restrictive for delete to anon, authenticated
  using (public.can_write_app_file(bucket_id, name));

-- ---------------------------------------------------------------------------
-- 3. Payments: only void_student_payment (admin, reason required) can cancel.
-- ---------------------------------------------------------------------------
drop function if exists public.void_student_course_payment(uuid, text);

-- ---------------------------------------------------------------------------
-- 4. Balances and access status: yourself or staff.
--    Every balance function ends up in one of the three "paid" functions below.
-- ---------------------------------------------------------------------------
create or replace function public.require_self_or_staff(p_user_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated')
     and p_user_id is distinct from auth.uid()
     and public.current_user_role() not in ('admin', 'teacher') then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
end $$;

create or replace function public.student_school_total_paid(p_student_id uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_self_or_staff(p_student_id);
  return (
    select coalesce(sum(amount), 0)::integer
    from public.student_course_payments
    where student_id = p_student_id and voided_at is null
  );
end $$;

create or replace function public.student_fee_paid(p_student_id uuid, p_year_id uuid, p_fee_type text)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_self_or_staff(p_student_id);
  return (
    select coalesce(sum(amount), 0)::integer
    from public.student_course_payments
    where student_id = p_student_id
      and academic_year_id = p_year_id
      and voided_at is null
      and (case when payment_type = 'registration_fee' then 'registration_fee' else 'school_fee' end) = p_fee_type
  );
end $$;

create or replace function public.library_user_total_paid(p_user_id uuid)
returns integer language plpgsql stable security definer set search_path = public as $$
begin
  perform public.require_self_or_staff(p_user_id);
  return (
    select coalesce(sum(amount), 0)::integer
    from public.library_user_payments
    where user_id = p_user_id and voided_at is null
  );
end $$;

-- List only your own line, unless staff (otherwise the check above would make
-- the whole query fail).
create or replace view public.v_student_school_payment_summary
with (security_invoker = true, security_barrier = true) as
select
  p.id as student_id,
  coalesce(
    (select sum(r.registration_fee + r.school_fee)::integer
     from public.student_registrations r where r.student_id = p.id),
    public.school_fee_amount()
  ) as fee_amount,
  'XAF'::text as currency,
  public.student_school_total_paid(p.id) as total_paid,
  public.student_school_total_owed(p.id) as total_owed
from public.profiles p
where p.role = 'student'
  and (p.id = auth.uid() or public.current_user_role() in ('admin', 'teacher'));

create or replace view public.v_library_user_payment_summary
with (security_invoker = true, security_barrier = true) as
select
  p.id as user_id,
  public.library_fee_amount() as fee_amount,
  'XAF'::text as currency,
  public.library_user_total_paid(p.id) as total_paid,
  public.library_user_total_owed(p.id) as total_owed
from public.profiles p
where p.role = 'library_user'
  and (p.id = auth.uid() or public.current_user_role() in ('admin', 'teacher'));

-- Not for visitors, and internal helpers not for clients at all.
do $$
declare f text;
begin
  foreach f in array array[
    'user_total_owed(uuid)', 'get_user_access_status(uuid)',
    'library_user_total_paid(uuid)', 'library_user_total_owed(uuid)',
    'student_school_total_paid(uuid)', 'student_school_total_owed(uuid)',
    'student_course_total_owed(uuid)', 'student_fee_paid(uuid, uuid, text)'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke execute on function public.%s from public, anon', f);
      execute format('grant execute on function public.%s to authenticated, service_role', f);
    end if;
  end loop;

  foreach f in array array[
    'user_is_course_blocked(uuid)', 'user_is_library_blocked(uuid)', 'user_is_resource_blocked(uuid)',
    'user_access_override_allows(uuid)', 'user_access_override_blocks(uuid)',
    'student_course_paid_amount(uuid, uuid)', 'student_course_outstanding(uuid, uuid)',
    'student_course_payment_credit(uuid)'
  ] loop
    if to_regprocedure('public.' || f) is not null then
      execute format('revoke execute on function public.%s from public, anon, authenticated', f);
      execute format('grant execute on function public.%s to service_role', f);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Library: a blocked account no longer sees the books.
-- ---------------------------------------------------------------------------
drop policy if exists books_require_library_access on public.books;
create policy books_require_library_access on public.books
  as restrictive for select to anon, authenticated
  using (public.current_user_has_library_access());

-- ---------------------------------------------------------------------------
-- 6. Lesson resources: visible only when the lesson itself is.
-- ---------------------------------------------------------------------------
drop policy if exists lesson_resources_require_lesson on public.lesson_resources;
create policy lesson_resources_require_lesson on public.lesson_resources
  as restrictive for select to anon, authenticated
  using (exists (select 1 from public.lessons l where l.id = lesson_resources.lesson_id));

-- ---------------------------------------------------------------------------
-- 7. Course views obey the reader's own permissions.
-- ---------------------------------------------------------------------------
do $$
declare v text;
begin
  foreach v in array array['v_course_detail', 'v_course_fees'] loop
    if to_regclass('public.' || v) is not null then
      execute format('alter view public.%I set (security_invoker = true)', v);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 8. Forum rooms: deleting (is_deleted = true) failed even for the creator,
--    because the updated row was no longer readable. Admins can now moderate.
-- ---------------------------------------------------------------------------
drop policy if exists rooms_read_own_or_admin on public.rooms;
create policy rooms_read_own_or_admin on public.rooms for select to authenticated
  using (created_by = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists rooms_update_admin on public.rooms;
create policy rooms_update_admin on public.rooms for update to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

notify pgrst, 'reload schema';
