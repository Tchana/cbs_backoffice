-- =============================================================================
-- Students open a course only when a teacher or admin decides so.
--
--   courses.visibility  'hidden' (default) | 'all' students | 'selected' students
--   course_access       the students chosen for a 'selected' course
--
-- A course a student may not open is locked: they see its page, description,
-- overview and the titles of its files, but no file, link, discussion or
-- assignment. Inactive courses are not shown at all.
--
-- A student always keeps a course they have taken: started or completed it,
-- handed work in, or attended one of its sessions. Teachers and admins see all.
-- Fee blocking still applies. Safe to re-run. Run after 017.
-- =============================================================================

alter table public.courses
  add column if not exists visibility text not null default 'hidden';
alter table public.courses drop constraint if exists courses_visibility_check;
alter table public.courses
  add constraint courses_visibility_check check (visibility in ('hidden', 'all', 'selected'));

-- Chosen students. Not "enrollments": enrolling can create a fee charge.
create table if not exists public.course_access (
  course_id uuid not null references public.courses (id) on delete cascade,
  student_id uuid not null references public.profiles (id) on delete cascade,
  granted_by uuid default auth.uid(),
  created_at timestamptz not null default now(),
  primary key (course_id, student_id)
);
alter table public.course_access enable row level security;
grant select, insert, delete on public.course_access to authenticated;

drop policy if exists course_access_read on public.course_access;
create policy course_access_read on public.course_access for select to authenticated
  using (student_id = auth.uid() or public.can_manage_course(course_id));
drop policy if exists course_access_add on public.course_access;
create policy course_access_add on public.course_access for insert to authenticated
  with check (public.can_manage_course(course_id));
drop policy if exists course_access_remove on public.course_access;
create policy course_access_remove on public.course_access for delete to authenticated
  using (public.can_manage_course(course_id));

-- Courses a student has opened a lesson or file of.
create table if not exists public.course_starts (
  student_id uuid not null references public.profiles (id) on delete cascade,
  course_id uuid not null references public.courses (id) on delete cascade,
  started_at timestamptz not null default now(),
  primary key (student_id, course_id)
);
alter table public.course_starts enable row level security;
grant select on public.course_starts to authenticated;

drop policy if exists course_starts_read on public.course_starts;
create policy course_starts_read on public.course_starts for select to authenticated
  using (student_id = auth.uid() or public.can_manage_course(course_id));

create or replace function public.current_user_has_taken_course(p_course_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
      select 1 from public.course_starts
      where course_id = p_course_id and student_id = auth.uid())
    or exists (
      select 1 from public.student_course_progress
      where course_id = p_course_id and student_id = auth.uid()
        and status in ('in_progress', 'completed'))
    or exists (
      select 1 from public.assignment_submissions s
      join public.assignments a on a.id = s.assignment_id
      where a.course_id = p_course_id and s.student_id = auth.uid())
    or exists (
      select 1 from public.session_attendance t
      join public.course_sessions c on c.id = t.session_id
      where c.course_id = p_course_id and t.student_id = auth.uid() and t.present);
$$;

-- The one rule. Lessons, assignments, files and announcements already ask it.
create or replace function public.current_user_can_access_course(p_course_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    public.current_user_role() in ('admin', 'teacher')
    or (public.current_user_has_course_access() and (
      public.current_user_has_taken_course(p_course_id)
      or exists (
        select 1 from public.courses c
        where c.id = p_course_id and c.active
          and (c.visibility = 'all'
            or (c.visibility = 'selected' and exists (
              select 1 from public.course_access a
              where a.course_id = c.id and a.student_id = auth.uid())))))),
    false);
$$;

-- Whether the course page may be shown at all, open or locked.
create or replace function public.current_user_can_preview_course(p_course_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    public.current_user_can_access_course(p_course_id)
    or (public.current_user_has_course_access() and exists (
      select 1 from public.courses c where c.id = p_course_id and c.active)),
    false);
$$;

-- What a student may know about the courses locked to them: lesson and file
-- titles, never links. Lessons themselves stay unreadable to them.
create or replace function public.locked_course_outlines()
returns table (course_id uuid, lessons jsonb)
language sql stable security definer set search_path = public as $$
  select c.id, coalesce((
    select jsonb_agg(jsonb_build_object(
      'id', l.id,
      'title', l.title,
      'sort_order', l.sort_order,
      'resources', coalesce(
        (select jsonb_agg(jsonb_build_object(
             'resource_type', r.resource_type, 'title', r.title, 'sort_order', r.sort_order)
           order by r.sort_order, r.created_at)
         from public.lesson_resources r where r.lesson_id = l.id),
        case when coalesce(l.file_url, '') <> ''
          then jsonb_build_array(jsonb_build_object('resource_type', 'pdf', 'title', l.title))
          else '[]'::jsonb end))
      order by l.sort_order, l.created_at)
    from public.lessons l where l.course_id = c.id), '[]'::jsonb)
  from public.courses c
  where public.current_user_role() = 'student'
    and public.current_user_can_preview_course(c.id)
    and not public.current_user_can_access_course(c.id);
$$;
revoke execute on function public.locked_course_outlines() from public, anon;
grant execute on function public.locked_course_outlines() to authenticated;

-- The app calls this when a student opens a lesson or a course file.
create or replace function public.mark_course_started(p_course_id uuid)
returns void language sql volatile security definer set search_path = public as $$
  insert into public.course_starts (student_id, course_id)
  select auth.uid(), p_course_id
  where public.current_user_role() = 'student'
    and public.current_user_can_access_course(p_course_id)
  on conflict do nothing;
$$;
revoke execute on function public.mark_course_started(uuid) from public, anon;
grant execute on function public.mark_course_started(uuid) to authenticated;

-- A forum room that belongs to a course follows the course.
create or replace function public.current_user_can_see_room_course(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    (select r.course_id is null or public.current_user_can_access_course(r.course_id)
     from public.rooms r where r.id = p_room_id),
    true);
$$;

-- "Restrictive" policies must pass whatever other policies allow, so older
-- "everyone signed in may read" policies cannot get round them.
drop policy if exists visibility_courses on public.courses;
create policy visibility_courses on public.courses as restrictive for select
  using (public.current_user_can_preview_course(id));

drop policy if exists visibility_lessons on public.lessons;
create policy visibility_lessons on public.lessons as restrictive for select
  using (public.current_user_can_access_course(course_id));

drop policy if exists visibility_lesson_resources on public.lesson_resources;
create policy visibility_lesson_resources on public.lesson_resources as restrictive for select
  using (exists (select 1 from public.lessons l where l.id = lesson_resources.lesson_id));

drop policy if exists visibility_overview_videos on public.course_overview_videos;
create policy visibility_overview_videos on public.course_overview_videos as restrictive for select
  using (public.current_user_can_preview_course(course_id));

drop policy if exists visibility_sessions on public.course_sessions;
create policy visibility_sessions on public.course_sessions as restrictive for select
  using (public.current_user_can_access_course(course_id));

drop policy if exists visibility_comments on public.course_comments;
create policy visibility_comments on public.course_comments as restrictive for select
  using (public.current_user_can_access_course(course_id));
drop policy if exists visibility_comments_add on public.course_comments;
create policy visibility_comments_add on public.course_comments as restrictive for insert
  with check (public.current_user_can_access_course(course_id));

-- A comment or message cannot be edited, or moved, into a locked course.
drop policy if exists visibility_comments_change on public.course_comments;
create policy visibility_comments_change on public.course_comments as restrictive for update
  using (public.current_user_can_access_course(course_id))
  with check (public.current_user_can_access_course(course_id));

drop policy if exists visibility_rooms on public.rooms;
create policy visibility_rooms on public.rooms as restrictive for select
  using (course_id is null or public.current_user_can_access_course(course_id));

drop policy if exists visibility_messages on public.messages;
create policy visibility_messages on public.messages as restrictive for select
  using (public.current_user_can_see_room_course(room_id));
drop policy if exists visibility_messages_add on public.messages;
create policy visibility_messages_add on public.messages as restrictive for insert
  with check (public.current_user_can_see_room_course(room_id));

drop policy if exists visibility_messages_change on public.messages;
create policy visibility_messages_change on public.messages as restrictive for update
  using (public.current_user_can_see_room_course(room_id))
  with check (public.current_user_can_see_room_course(room_id));

drop policy if exists visibility_participants_add on public.room_participants;
create policy visibility_participants_add on public.room_participants as restrictive for insert
  with check (public.current_user_can_see_room_course(room_id));

notify pgrst, 'reload schema';
