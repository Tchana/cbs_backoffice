-- =============================================================================
-- Who may open or add the large files kept in Cloudflare R2.
-- Used by the r2-files server function. Run after 011. Safe to re-run.
-- The read rules match 012_private_files.sql; change both together.
-- =============================================================================

create or replace function public.r2_file_access(p_bucket text, p_name text, p_write boolean)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_role text := coalesce(public.current_user_role(), '');
  v_folder text := split_part(coalesce(p_name, ''), '/', 1);
  v_id uuid;
begin
  if auth.uid() is null or p_bucket is null
     or p_bucket not in ('book-files', 'lesson-files', 'assignment-files', 'assignment-submissions') then
    return false;
  end if;
  if v_role = 'admin' then
    return true;
  end if;
  if v_folder ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    v_id := v_folder::uuid;
  end if;

  if p_bucket = 'book-files' then
    return not p_write and public.current_user_has_library_access();
  elsif p_bucket = 'lesson-files' then
    if p_write then
      return v_id is not null and public.can_manage_course(v_id);
    end if;
    return v_role = 'teacher'
      or (v_id is null and public.current_user_has_course_access())
      or (v_id is not null and public.current_user_can_access_course(v_id));
  elsif p_bucket = 'assignment-files' then
    return exists (
      select 1 from public.assignments a
      where a.id = v_id
        and (public.can_manage_course(a.course_id)
             or (not p_write and a.published and public.current_user_can_access_course(a.course_id)))
    );
  end if;

  -- A student adds and opens their own answers; the course's staff may open them.
  return exists (
    select 1 from public.assignment_submissions s
    join public.assignments a on a.id = s.assignment_id
    where s.id = v_id
      and (s.student_id = auth.uid() or (not p_write and public.can_manage_course(a.course_id)))
  );
end $$;

revoke execute on function public.r2_file_access(text, text, boolean) from public, anon;
grant execute on function public.r2_file_access(text, text, boolean) to authenticated, service_role;

notify pgrst, 'reload schema';
