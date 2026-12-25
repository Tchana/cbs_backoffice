-- =============================================================================
-- Lesson files, books, homework and student answers are no longer public links.
-- Run after 011. Safe to re-run. Deletes and moves no file.
--
-- WAIT before running this one: deploy the backoffice and release the mobile
-- app first. The old backoffice opens these files by public link, and the old
-- app does so for audio, so both would stop opening them.
--
-- Stored links stay as they are: the apps turn them into temporary links.
-- To undo: update storage.buckets set public = true where id in (the 4 below);
-- =============================================================================

do $$
begin
  if to_regprocedure('public.can_access_room(uuid)') is null then
    raise exception 'Run migration 011 first';
  end if;
end $$;

-- Paths: lesson-files/<course>/..., assignment-files/<assignment>/...,
-- assignment-submissions/<submission>/...
create or replace function public.can_read_private_file(p_bucket text, p_name text)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  v_folder text := split_part(p_name, '/', 1);
  v_id uuid;
begin
  if p_bucket is null
     or p_bucket not in ('book-files', 'lesson-files', 'assignment-files', 'assignment-submissions') then
    return true; -- other buckets keep their own rules
  end if;
  if public.current_user_role() = 'admin' then
    return true;
  end if;
  if p_bucket = 'book-files' then
    return public.current_user_has_library_access();
  end if;
  if v_folder ~* '^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$' then
    v_id := v_folder::uuid;
  end if;

  if p_bucket = 'lesson-files' then
    -- Older files may not be stored under a course id.
    return public.current_user_role() = 'teacher'
      or (v_id is null and public.current_user_has_course_access())
      or (v_id is not null and public.current_user_can_access_course(v_id));
  elsif p_bucket = 'assignment-files' then
    return exists (
      select 1 from public.assignments a
      where a.id = v_id
        and (public.can_manage_course(a.course_id)
             or (a.published and public.current_user_can_access_course(a.course_id)))
    );
  end if;

  return exists (
    select 1 from public.assignment_submissions s
    join public.assignments a on a.id = s.assignment_id
    where s.id = v_id
      and (s.student_id = auth.uid() or public.can_manage_course(a.course_id))
  );
end $$;

drop policy if exists private_files_guard_read on storage.objects;
create policy private_files_guard_read on storage.objects
  as restrictive for select to anon, authenticated
  using (public.can_read_private_file(bucket_id, name));

-- Reading must be allowed for temporary links to work.
drop policy if exists private_files_read on storage.objects;
create policy private_files_read on storage.objects
  for select to authenticated
  using (
    bucket_id in ('book-files', 'lesson-files', 'assignment-files', 'assignment-submissions')
    and public.can_read_private_file(bucket_id, name)
  );

update storage.buckets set public = false
where id in ('book-files', 'lesson-files', 'assignment-files', 'assignment-submissions');

notify pgrst, 'reload schema';
