-- =============================================================================
-- Emergency undo of 018_course_visibility.sql: students get the access rules
-- they had before it. Tables and choices made on the admin site are kept, so
-- running 018 and then 020 again restores the locking. Not a migration: run by hand, only if
-- needed.
-- =============================================================================

drop policy if exists visibility_courses on public.courses;
drop policy if exists visibility_lessons on public.lessons;
drop policy if exists visibility_lesson_resources on public.lesson_resources;
drop policy if exists visibility_overview_videos on public.course_overview_videos;
drop policy if exists visibility_sessions on public.course_sessions;
drop policy if exists visibility_comments on public.course_comments;
drop policy if exists visibility_comments_add on public.course_comments;
drop policy if exists visibility_comments_change on public.course_comments;
drop policy if exists visibility_rooms on public.rooms;
drop policy if exists visibility_messages on public.messages;
drop policy if exists visibility_messages_add on public.messages;
drop policy if exists visibility_messages_change on public.messages;
drop policy if exists visibility_participants_add on public.room_participants;

-- The rule as it was, copied from 007_course_overhaul.sql.
create or replace function public.current_user_can_access_course(p_course_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.current_user_has_course_access()
    and exists (
      select 1
      from public.courses c
      where c.id = p_course_id
        and c.active = true
    );
$$;

notify pgrst, 'reload schema';
