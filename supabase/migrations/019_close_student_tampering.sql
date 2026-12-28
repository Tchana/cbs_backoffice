-- =============================================================================
-- Close what a visitor or a student could read or change but never should.
--
--   * payment and subscription functions that checked nobody
--   * three finance views that showed everyone's records, even signed out
--   * events, settings and articles that any signed-in person could edit
--   * a student's own account email, handed-in files and graded work
--
-- Safe to re-run. Does not depend on 017 or 018, so it can be applied first.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Server-only functions. Neither the app nor the admin site calls them;
--    triggers and other functions that do run with the owner's rights.
-- ---------------------------------------------------------------------------

do $$
declare f regprocedure;
begin
  -- This trigger ran with the student's rights and calls one of them.
  if to_regprocedure('public.trg_recalc_submission_scores_wrapper()') is not null then
    alter function public.trg_recalc_submission_scores_wrapper() security definer;
    alter function public.trg_recalc_submission_scores_wrapper() set search_path = public;
  end if;

  for f in
    select p.oid::regprocedure from pg_proc p
    where p.pronamespace = 'public'::regnamespace
      and p.proname in (
        'record_payment_and_allocate_fifo',
        'record_subscription_installment_payment',
        'extend_or_insert_subscription',
        'apply_subscription_entitlement',
        'ensure_subscription_installments',
        'recalc_submission_scores')
  loop
    execute format('revoke execute on function %s from public, anon, authenticated', f);
    execute format('grant execute on function %s to service_role', f);
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 2. Finance views follow the rights of whoever reads them.
-- ---------------------------------------------------------------------------
do $$
declare v text;
begin
  foreach v in array array[
    'v_student_finance_summary', 'v_subscription_receivables', 'v_user_subscription_status']
  loop
    if to_regclass('public.' || v) is not null then
      execute format('alter view public.%I set (security_invoker = true)', v);
      execute format('revoke all on public.%I from anon', v);
      execute format('revoke insert, update, delete on public.%I from authenticated', v);
    end if;
  end loop;
end $$;

-- ---------------------------------------------------------------------------
-- 3. Only admins change events, settings and articles.
--    "Restrictive" policies pass over the older "any signed-in person" ones.
-- ---------------------------------------------------------------------------
do $$
declare t text;
begin
  foreach t in array array['events', 'settings', 'articles'] loop
    if to_regclass('public.' || t) is null then continue; end if;
    execute format('drop policy if exists admin_only_insert on public.%I', t);
    execute format('create policy admin_only_insert on public.%I as restrictive for insert
      with check (public.current_user_role() = ''admin'')', t);
    execute format('drop policy if exists admin_only_update on public.%I', t);
    execute format('create policy admin_only_update on public.%I as restrictive for update
      using (public.current_user_role() = ''admin'')
      with check (public.current_user_role() = ''admin'')', t);
    execute format('drop policy if exists admin_only_delete on public.%I', t);
    execute format('create policy admin_only_delete on public.%I as restrictive for delete
      using (public.current_user_role() = ''admin'')', t);
  end loop;

  if to_regclass('public.articles') is not null then
    drop policy if exists drafts_for_admins_only on public.articles;
    create policy drafts_for_admins_only on public.articles as restrictive for select
      using (status = 'published' or public.current_user_role() = 'admin');
  end if;
end $$;

drop policy if exists site_pictures_admin_insert on storage.objects;
create policy site_pictures_admin_insert on storage.objects as restrictive for insert
  with check (bucket_id not in ('articles', 'events') or public.current_user_role() = 'admin');
drop policy if exists site_pictures_admin_update on storage.objects;
create policy site_pictures_admin_update on storage.objects as restrictive for update
  using (bucket_id not in ('articles', 'events') or public.current_user_role() = 'admin');
drop policy if exists site_pictures_admin_delete on storage.objects;
create policy site_pictures_admin_delete on storage.objects as restrictive for delete
  using (bucket_id not in ('articles', 'events') or public.current_user_role() = 'admin');

-- ---------------------------------------------------------------------------
-- 4. Only an admin changes a profile's role, access or email.
-- ---------------------------------------------------------------------------
create or replace function public.guard_profile_privileges()
returns trigger language plpgsql security definer set search_path = public as $$
declare
  v_jwt_role text := coalesce(auth.role(), '');
  v_signup boolean := session_user = 'supabase_auth_admin';
  v_old jsonb;
  v_new jsonb := to_jsonb(new);
  v_key text;
begin
  if not v_signup then
    if v_jwt_role not in ('anon', 'authenticated') or public.current_user_role() = 'admin' then
      return new;
    end if;
  end if;

  if tg_op = 'INSERT' then
    if coalesce(new.role, '') not in ('student', 'library_user') then
      new.role := 'student';
    end if;
    v_new := to_jsonb(new);
    -- Reset access flags to their defaults (only those this database has).
    new := jsonb_populate_record(new, (
      select coalesce(jsonb_object_agg(k, v), '{}'::jsonb)
      from (values ('resource_access', to_jsonb('default'::text)),
                   ('subscription_type', to_jsonb('none'::text)),
                   ('school_max_level', to_jsonb(0))) as d(k, v)
      where v_new ? d.k
    ));
    return new;
  end if;

  v_old := to_jsonb(old);
  foreach v_key in array array['email', 'role', 'resource_access', 'subscription_type', 'school_max_level'] loop
    if (v_new -> v_key) is distinct from (v_old -> v_key) then
      if v_signup then
        new := jsonb_populate_record(new, jsonb_build_object(v_key, v_old -> v_key));
      else
        raise exception 'Only an admin can change %', v_key using errcode = '42501';
      end if;
    end if;
  end loop;
  return new;
end $$;

-- ---------------------------------------------------------------------------
-- 5. Work that was handed in stays as it was.
-- ---------------------------------------------------------------------------
drop policy if exists handed_in_files_keep on storage.objects;
create policy handed_in_files_keep on storage.objects as restrictive for update
  using (bucket_id <> 'assignment-submissions'
    or public.current_user_role() in ('admin', 'teacher')
    or not exists (
      select 1 from public.assignment_submission_answers a
      where position(objects.name in coalesce(a.student_answer_pdf_url, '')) > 0));
drop policy if exists handed_in_files_no_delete on storage.objects;
create policy handed_in_files_no_delete on storage.objects as restrictive for delete
  using (bucket_id <> 'assignment-submissions'
    or public.current_user_role() in ('admin', 'teacher')
    or not exists (
      select 1 from public.assignment_submission_answers a
      where position(objects.name in coalesce(a.student_answer_pdf_url, '')) > 0));

-- A function, because a policy may not look up its own table.
create or replace function public.submission_is_graded(p_submission_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select exists (
    select 1 from public.assignment_submission_answers
    where submission_id = p_submission_id
      and (teacher_points is not null or teacher_feedback is not null));
$$;
revoke execute on function public.submission_is_graded(uuid) from public, anon;
grant execute on function public.submission_is_graded(uuid) to authenticated, service_role;

drop policy if exists no_answers_after_grading on public.assignment_submission_answers;
create policy no_answers_after_grading on public.assignment_submission_answers
  as restrictive for insert
  with check (public.current_user_role() in ('admin', 'teacher')
    or not public.submission_is_graded(submission_id));

notify pgrst, 'reload schema';
