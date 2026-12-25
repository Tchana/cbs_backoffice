-- =============================================================================
-- Teachers manage only their own courses; private forum rooms are private.
-- Run after 010. Safe to re-run. Changes no existing data.
--
-- "as restrictive" policies apply on top of every other policy.
-- =============================================================================

do $$
begin
  if to_regprocedure('public.can_write_app_file(text, text)') is null then
    raise exception 'Run migration 010 first';
  end if;
end $$;

-- ---------------------------------------------------------------------------
-- 1. Lessons, resources, overview videos and lesson files: the teacher of the
--    course, or an admin. Every teacher can still read every course.
-- ---------------------------------------------------------------------------
create or replace function public.can_manage_lesson(p_lesson_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select public.can_manage_course(l.course_id) from public.lessons l where l.id = p_lesson_id),
    false);
$$;

-- Lesson files are stored as <course id>/<file>.
create or replace function public.can_write_lesson_file(p_bucket text, p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare v_folder text := split_part(p_name, '/', 1);
begin
  if p_bucket is distinct from 'lesson-files' or public.current_user_role() = 'admin' then
    return true; -- other buckets keep their own rules
  end if;
  if v_folder !~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    return false;
  end if;
  return public.can_manage_course(v_folder::uuid);
end $$;

do $$
declare
  r record;
begin
  for r in
    select * from (values
      ('public.lessons',                'lessons_own_course',          'public.can_manage_course(course_id)'),
      ('public.course_overview_videos', 'overview_videos_own_course',  'public.can_manage_course(course_id)'),
      ('public.lesson_resources',       'lesson_resources_own_course', 'public.can_manage_lesson(lesson_id)'),
      ('storage.objects',               'lesson_files_own_course',     'public.can_write_lesson_file(bucket_id, name)')
    ) as t(tbl, pol, rule)
  loop
    execute format('drop policy if exists %I on %s', r.pol || '_insert', r.tbl);
    execute format('drop policy if exists %I on %s', r.pol || '_update', r.tbl);
    execute format('drop policy if exists %I on %s', r.pol || '_delete', r.tbl);
    execute format('create policy %I on %s as restrictive for insert to anon, authenticated with check (%s)',
      r.pol || '_insert', r.tbl, r.rule);
    execute format('create policy %I on %s as restrictive for update to anon, authenticated using (%s) with check (%s)',
      r.pol || '_update', r.tbl, r.rule, r.rule);
    execute format('create policy %I on %s as restrictive for delete to anon, authenticated using (%s)',
      r.pol || '_delete', r.tbl, r.rule);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Private rooms: visible to the creator, the members and admins.
--    Public rooms stay open to every signed-in user.
-- ---------------------------------------------------------------------------
create or replace function public.is_room_member(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.room_participants
    where room_id = p_room_id and user_id = auth.uid()
  );
$$;

create or replace function public.can_manage_room(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.current_user_role() = 'admin'
    or exists (select 1 from public.rooms where id = p_room_id and created_by = auth.uid());
$$;

create or replace function public.room_is_public(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.rooms where id = p_room_id and not coalesce(is_private, false)
  );
$$;

create or replace function public.can_access_room(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select public.room_is_public(p_room_id)
    or public.is_room_member(p_room_id)
    or public.can_manage_room(p_room_id);
$$;

drop policy if exists rooms_private_read on public.rooms;
create policy rooms_private_read on public.rooms
  as restrictive for select to anon, authenticated
  using (
    not coalesce(is_private, false)
    or created_by = auth.uid()
    or public.is_room_member(id)
    or public.current_user_role() = 'admin'
  );

drop policy if exists messages_private_read on public.messages;
create policy messages_private_read on public.messages
  as restrictive for select to anon, authenticated
  using (public.can_access_room(room_id));

drop policy if exists messages_private_insert on public.messages;
create policy messages_private_insert on public.messages
  as restrictive for insert to anon, authenticated
  with check (public.can_access_room(room_id));

-- Also stops someone moving their own message into a private room.
drop policy if exists messages_private_update on public.messages;
create policy messages_private_update on public.messages
  as restrictive for update to anon, authenticated
  using (public.can_access_room(room_id))
  with check (public.can_access_room(room_id));

drop policy if exists participants_private_read on public.room_participants;
create policy participants_private_read on public.room_participants
  as restrictive for select to anon, authenticated
  using (user_id = auth.uid() or public.can_access_room(room_id));

-- Nobody adds themselves to a private room; the creator adds them (below).
drop policy if exists participants_private_insert on public.room_participants;
create policy participants_private_insert on public.room_participants
  as restrictive for insert to anon, authenticated
  with check (public.room_is_public(room_id) or public.can_manage_room(room_id));

drop policy if exists participants_private_update on public.room_participants;
create policy participants_private_update on public.room_participants
  as restrictive for update to anon, authenticated
  using (public.can_access_room(room_id))
  with check (public.room_is_public(room_id) or public.can_manage_room(room_id));

-- Member management, for the creator of the room or an admin.
create or replace function public.add_room_member(p_room_id uuid, p_email text)
returns void language plpgsql security definer set search_path = public as $$
declare v_user uuid;
begin
  if not public.can_manage_room(p_room_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  select u.id into v_user
  from auth.users u join public.profiles p on p.id = u.id
  where lower(u.email) = lower(trim(p_email));
  if v_user is null then
    raise exception 'User not found' using errcode = 'P0002';
  end if;
  insert into public.room_participants (room_id, user_id)
  values (p_room_id, v_user) on conflict do nothing;
end $$;

create or replace function public.remove_room_member(p_room_id uuid, p_user_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  if not public.can_manage_room(p_room_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  delete from public.room_participants where room_id = p_room_id and user_id = p_user_id;
end $$;

create or replace function public.list_room_members(p_room_id uuid)
returns table (user_id uuid, full_name text)
language plpgsql stable security definer set search_path = public as $$
begin
  if not public.can_manage_room(p_room_id) then
    raise exception 'Not authorized' using errcode = '42501';
  end if;
  return query
    select p.id, coalesce(nullif(trim(concat_ws(' ', p.first_name, p.last_name)), ''), p.email)::text
    from public.room_participants rp join public.profiles p on p.id = rp.user_id
    where rp.room_id = p_room_id
    order by 2;
end $$;

revoke execute on function public.add_room_member(uuid, text) from public, anon;
revoke execute on function public.remove_room_member(uuid, uuid) from public, anon;
revoke execute on function public.list_room_members(uuid) from public, anon;
grant execute on function public.add_room_member(uuid, text) to authenticated;
grant execute on function public.remove_room_member(uuid, uuid) to authenticated;
grant execute on function public.list_room_members(uuid) to authenticated;

notify pgrst, 'reload schema';
