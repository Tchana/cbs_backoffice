-- =============================================================================
-- A student sees only the discussions of courses they can open.
--
-- Rooms that belong to no course (General, Questions & Answers, rooms made by
-- hand) are now for teachers and admins only. Nothing is deleted or moved.
-- Safe to re-run. Run after 018, and again if 018 is re-run.
-- =============================================================================

-- Used by the message and room-membership rules added in 018.
create or replace function public.current_user_can_see_room_course(p_room_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(
    public.current_user_role() in ('admin', 'teacher')
    or (select r.course_id is not null and public.current_user_can_access_course(r.course_id)
        from public.rooms r where r.id = p_room_id),
    false);
$$;

drop policy if exists visibility_rooms on public.rooms;
create policy visibility_rooms on public.rooms as restrictive for select
  using (
    public.current_user_role() in ('admin', 'teacher')
    or (course_id is not null and public.current_user_can_access_course(course_id))
  );

notify pgrst, 'reload schema';
