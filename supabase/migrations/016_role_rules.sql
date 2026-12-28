-- =============================================================================
-- Who may do what (rules confirmed on 2026-12-25). Run after 015. Safe to re-run.
--   Courses       : a teacher creates and edits their own; only an admin deletes or picks the teacher.
--   Finance       : admin only. Teachers no longer see payments, debts or course fees.
--   Announcements : a teacher writes for their own courses; only an admin writes to the whole school.
--   Forum         : every course has its room, created with it; other rooms are created by an admin.
--   Accounts      : a profile row is created by the server or an admin, never by its owner.
-- Public sign-up itself is turned off in the Supabase dashboard (Authentication settings).
-- =============================================================================

-- ----------------------------------------------------------------------------- Accounts
drop policy if exists "profiles_insert" on public.profiles;
create policy "profiles_insert" on public.profiles for insert to authenticated
  with check (public.current_user_role() = 'admin');

-- ----------------------------------------------------------------------------- Courses
-- These two older policies let any teacher edit any course.
drop policy if exists "Teachers and admins can insert courses" on public.courses;
drop policy if exists "Teachers and admins can update courses" on public.courses;
drop policy if exists "courses_insert_admin" on public.courses;
drop policy if exists "courses_update_admin" on public.courses;
drop policy if exists "courses_insert_own_or_admin" on public.courses;
drop policy if exists "courses_update_own_or_admin" on public.courses;

create policy "courses_insert_own_or_admin" on public.courses for insert to authenticated
  with check (
    public.current_user_role() = 'admin'
    or (public.current_user_role() = 'teacher' and teacher_id = auth.uid())
  );

create policy "courses_update_own_or_admin" on public.courses for update to authenticated
  using (
    public.current_user_role() = 'admin'
    or (public.current_user_role() = 'teacher' and teacher_id = auth.uid())
  )
  with check (
    public.current_user_role() = 'admin'
    or (public.current_user_role() = 'teacher' and teacher_id = auth.uid())
  );

-- Prices belong to finance: what a teacher sends is ignored.
create or replace function public.guard_course_price()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if coalesce(auth.role(), '') in ('anon', 'authenticated')
     and coalesce(public.current_user_role(), '') <> 'admin' then
    if tg_op = 'INSERT' then
      new.price_amount := 0;
      new.currency := 'XAF';
    else
      new.price_amount := old.price_amount;
      new.currency := old.currency;
    end if;
  end if;
  return new;
end $$;

drop trigger if exists courses_guard_price on public.courses;
create trigger courses_guard_price before insert or update on public.courses
  for each row execute function public.guard_course_price();

-- Covers are stored under the teacher's id: a teacher writes only in their own folder.
create or replace function public.can_write_app_file(p_bucket text, p_name text)
returns boolean language sql stable security definer set search_path = public as $$
  select case
    when p_bucket = 'avatars' then
      coalesce(split_part(p_name, '/', 1) = auth.uid()::text, false)
      or public.current_user_role() = 'admin'
    when p_bucket = 'lesson-files' then
      public.current_user_role() in ('admin', 'teacher')
    when p_bucket = 'course-covers' then
      public.current_user_role() = 'admin'
      or (public.current_user_role() = 'teacher'
          and coalesce(split_part(p_name, '/', 1) = auth.uid()::text, false))
    when p_bucket in ('book-covers', 'book-files', 'blog-images') then
      public.current_user_role() = 'admin'
    else true -- other buckets keep their own rules
  end;
$$;

-- ----------------------------------------------------------------------------- Finance
-- Restrictive, so it wins over every older rule that let teachers in. Students keep reading their own rows.
do $$
declare t text;
begin
  foreach t in array array[
    'student_course_payments', 'student_course_payment_allocations', 'library_user_payments', 'course_fees',
    'student_fee_charges', 'student_fee_payments', 'student_fee_allocations', 'student_fee_receipts',
    'payment_transactions', 'payment_webhook_events',
    'user_subscriptions', 'user_subscription_installments'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('drop policy if exists "finance_not_for_teachers" on public.%I', t);
      execute format(
        'create policy "finance_not_for_teachers" on public.%I as restrictive for all to anon, authenticated '
        || 'using (coalesce(public.current_user_role(), '''') <> ''teacher'') '
        || 'with check (coalesce(public.current_user_role(), '''') <> ''teacher'')', t);
    end if;
  end loop;
end $$;

-- Same functions as before, for admins only.
create or replace function public.require_self_or_staff(p_user_id uuid)
returns void language plpgsql stable security definer set search_path = public as $$
begin
  -- "Staff" means admin here: only payment totals use this check.
  if coalesce(auth.role(), '') in ('anon', 'authenticated')
     and p_user_id is distinct from auth.uid()
     and coalesce(public.current_user_role(), '') <> 'admin' then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
end $$;

do $$
declare
  f regprocedure;
  v_old constant text := 'public.current_user_role() not in (''admin'', ''teacher'')';
  v_new constant text := 'coalesce(public.current_user_role(), '''') <> ''admin''';
begin
  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in ('apply_student_course_credit', 'void_student_course_allocation',
                        'record_library_user_payment', 'upsert_course_fee', 'delete_course_fee')
  loop
    if position(v_old in pg_get_functiondef(f)) > 0 then
      execute replace(pg_get_functiondef(f), v_old, v_new);
    elsif position(v_new in pg_get_functiondef(f)) = 0 then
      raise exception '% has an unexpected role check; review it before running this migration', f;
    end if;
  end loop;
end $$;

-- ----------------------------------------------------------------------------- Announcements
drop policy if exists "announcements_teacher_admin_insert" on public.announcements;
create policy "announcements_teacher_admin_insert" on public.announcements for insert to authenticated
  with check (
    created_by = auth.uid()
    and (public.current_user_role() = 'admin' or public.can_manage_course(course_id))
  );

drop policy if exists "announcements_teacher_admin_update" on public.announcements;
create policy "announcements_teacher_admin_update" on public.announcements for update to authenticated
  using (public.current_user_role() = 'admin' or public.can_manage_course(course_id))
  with check (public.current_user_role() = 'admin' or public.can_manage_course(course_id));

-- ----------------------------------------------------------------------------- Forum
alter table public.rooms add column if not exists course_id uuid references public.courses(id) on delete set null;
create unique index if not exists rooms_one_per_course on public.rooms (course_id) where course_id is not null;

create or replace function public.create_room_for_new_course()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  insert into public.rooms (name, description, is_private, created_by, course_id)
  values (new.title, coalesce(nullif(trim(new.description), ''), 'Course discussion · ' || new.title),
          false, new.teacher_id, new.id);
  return new;
end $$;

-- Keeps the room in step with its course, and closes it when the course is deleted.
create or replace function public.sync_course_room()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if tg_op = 'DELETE' then
    update public.rooms set is_deleted = true, deleted_at = now(), deleted_by = auth.uid()
    where course_id = old.id;
    -- Without its course an announcement would become visible to the whole school.
    update public.announcements set published = false where course_id = old.id;
    return old;
  end if;
  update public.rooms set name = new.title, created_by = new.teacher_id where course_id = new.id;
  return new;
end $$;

drop trigger if exists trg_create_room_for_new_course on public.courses;
create trigger trg_create_room_for_new_course after insert on public.courses
  for each row execute function public.create_room_for_new_course();
drop trigger if exists trg_sync_course_room on public.courses;
create trigger trg_sync_course_room after update of title, teacher_id on public.courses
  for each row execute function public.sync_course_room();
drop trigger if exists trg_close_course_room on public.courses;
create trigger trg_close_course_room before delete on public.courses
  for each row execute function public.sync_course_room();

revoke execute on function public.create_room_for_new_course(), public.sync_course_room(),
  public.guard_course_price() from public, anon, authenticated;

-- Existing courses: adopt the public room that already has the course's name, else create one.
with pairs as (
  select distinct on (c.id) c.id as course_id, r.id as room_id
  from public.courses c
  join public.rooms r on r.name = c.title and r.course_id is null
    and not coalesce(r.is_deleted, false) and not coalesce(r.is_private, false)
  where not exists (select 1 from public.rooms x where x.course_id = c.id)
  order by c.id, r.created_at
), one_course_per_room as (
  select distinct on (room_id) room_id, course_id from pairs order by room_id, course_id
)
update public.rooms r set course_id = p.course_id, created_by = c.teacher_id
from one_course_per_room p join public.courses c on c.id = p.course_id
where r.id = p.room_id;

insert into public.rooms (name, description, is_private, created_by, course_id)
select c.title, coalesce(nullif(trim(c.description), ''), 'Course discussion · ' || c.title), false, c.teacher_id, c.id
from public.courses c
where not exists (select 1 from public.rooms r where r.course_id = c.id);

drop policy if exists "Authenticated users can create rooms" on public.rooms;
drop policy if exists "rooms_insert_admin" on public.rooms;
create policy "rooms_insert_admin" on public.rooms for insert to authenticated
  with check (public.current_user_role() = 'admin' and created_by = auth.uid());

-- People keep managing the rooms they created earlier, but not a course's room.
drop policy if exists "rooms_course_admin_update" on public.rooms;
create policy "rooms_course_admin_update" on public.rooms as restrictive for update to anon, authenticated
  using (course_id is null or public.current_user_role() = 'admin')
  with check (course_id is null or public.current_user_role() = 'admin');

-- Despite its name the first of these older policies let any signed-in person change anyone's messages.
drop policy if exists "Admin peut lire et gérer les messages" on public.messages;
drop policy if exists "Tout le monde peut envoyer un message" on public.messages;
drop policy if exists "messages_admin_all" on public.messages;
create policy "messages_admin_all" on public.messages for all to authenticated
  using (public.current_user_role() = 'admin')
  with check (public.current_user_role() = 'admin');

notify pgrst, 'reload schema';
