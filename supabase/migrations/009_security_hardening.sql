-- =============================================================================
-- Security: no self-made admins, no anonymous access to people's data.
-- Run after 008. Safe to re-run.
-- =============================================================================

-- For a visitor who is not logged in the role used to be NULL, and
-- "if current_user_role() <> 'admin'" then let them through. Return '' instead.
create or replace function public.current_user_role()
returns text language sql stable security definer set search_path = public as $$
  select coalesce((select lower(trim(role)) from public.profiles where id = auth.uid()), '');
$$;

-- ---------------------------------------------------------------------------
-- Roles and access flags can only be set by an admin, the server key, or SQL editor.
-- Public sign-up (auth service) may only ever create students or library users.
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
  foreach v_key in array array['role', 'resource_access', 'subscription_type', 'school_max_level'] loop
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

drop trigger if exists profiles_guard_privileges on public.profiles;
create trigger profiles_guard_privileges
  before insert or update on public.profiles
  for each row execute function public.guard_profile_privileges();

-- ---------------------------------------------------------------------------
-- Who can read a profile: yourself, staff, people who post in discussions.
-- ---------------------------------------------------------------------------
create or replace function public.profile_is_in_discussions(p_user_id uuid)
returns boolean language plpgsql stable security definer set search_path = public as $$
declare
  t text;
  v_found boolean;
begin
  foreach t in array array['course_comments', 'messages', 'room_participants'] loop
    if to_regclass('public.' || t) is not null then
      execute format('select exists (select 1 from public.%I where user_id = $1)', t)
        into v_found using p_user_id;
      if v_found then return true; end if;
    end if;
  end loop;
  return false;
end $$;

alter table public.profiles enable row level security;

-- The live rules differ from the repo, so replace whatever is there.
do $$
declare p record;
begin
  for p in select policyname from pg_policies where schemaname = 'public' and tablename = 'profiles' loop
    execute format('drop policy %I on public.profiles', p.policyname);
  end loop;
end $$;

create policy profiles_read on public.profiles for select to authenticated using (
  id = auth.uid()
  or public.current_user_role() in ('admin', 'teacher')
  or role in ('admin', 'teacher')
  or public.profile_is_in_discussions(id)
);
create policy profiles_insert on public.profiles for insert to authenticated
  with check (id = auth.uid() or public.current_user_role() = 'admin');
create policy profiles_update on public.profiles for update to authenticated
  using (id = auth.uid() or public.current_user_role() = 'admin')
  with check (id = auth.uid() or public.current_user_role() = 'admin');
create policy profiles_delete on public.profiles for delete to authenticated
  using (public.current_user_role() = 'admin');

revoke all on public.profiles from anon;

-- Summary views must obey the reader's own permissions.
do $$
declare v text;
begin
  foreach v in array array[
    'v_student_school_payment_summary', 'v_student_course_payment_summary', 'v_library_user_payment_summary',
    'v_student_course_balances', 'v_course_fees', 'v_course_detail'
  ] loop
    if to_regclass('public.' || v) is not null then
      execute format('revoke all on public.%I from anon', v);
    end if;
  end loop;
  foreach v in array array[
    'v_student_school_payment_summary', 'v_student_course_payment_summary', 'v_library_user_payment_summary',
    'v_student_course_balances'
  ] loop
    if to_regclass('public.' || v) is not null then
      execute format('alter view public.%I set (security_invoker = true)', v);
    end if;
  end loop;
end $$;

notify pgrst, 'reload schema';
