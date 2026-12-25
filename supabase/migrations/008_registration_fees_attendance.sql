-- =============================================================================
-- Academic years, student registration, fee receipts, course progress, attendance
-- Safe to re-run.
-- =============================================================================

create table if not exists public.academic_years (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  registration_fee integer not null default 0 check (registration_fee >= 0),
  school_fee integer not null default 0 check (school_fee >= 0),
  currency text not null default 'XAF',
  is_current boolean not null default false,
  created_at timestamptz not null default now()
);
create unique index if not exists academic_years_one_current
  on public.academic_years (is_current) where is_current;

-- Fees are copied onto the registration so later price changes never rewrite history.
create table if not exists public.student_registrations (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  academic_year_id uuid not null references public.academic_years(id) on delete restrict,
  registration_fee integer not null check (registration_fee >= 0),
  school_fee integer not null check (school_fee >= 0),
  registered_at date not null default current_date,
  notes text,
  created_at timestamptz not null default now(),
  created_by uuid references public.profiles(id) on delete set null,
  unique (student_id, academic_year_id)
);

alter table public.student_course_payments
  add column if not exists academic_year_id uuid references public.academic_years(id) on delete restrict,
  add column if not exists receipt_number text;

alter table public.student_course_payments
  drop constraint if exists student_course_payments_payment_type_check;
alter table public.student_course_payments
  add constraint student_course_payments_payment_type_check
  check (payment_type in ('school_fee', 'student_course_fee', 'registration_fee'));

create sequence if not exists public.receipt_number_seq;

create or replace function public.assign_receipt_number()
returns trigger language plpgsql security definer set search_path = public as $$
begin
  if new.receipt_number is null then
    new.receipt_number := 'CBS-' || to_char(coalesce(new.operation_date, now()), 'YYYY')
      || '-' || lpad(nextval('public.receipt_number_seq')::text, 6, '0');
  end if;
  return new;
end $$;

drop trigger if exists student_payments_receipt_number on public.student_course_payments;
create trigger student_payments_receipt_number
  before insert on public.student_course_payments
  for each row execute function public.assign_receipt_number();

do $$
declare r record;
begin
  for r in select id, operation_date from public.student_course_payments
           where receipt_number is null order by operation_date, created_at, id loop
    update public.student_course_payments
    set receipt_number = 'CBS-' || to_char(r.operation_date, 'YYYY') || '-'
      || lpad(nextval('public.receipt_number_seq')::text, 6, '0')
    where id = r.id;
  end loop;
end $$;

create unique index if not exists student_payments_receipt_number_key
  on public.student_course_payments (receipt_number);

-- ---------------------------------------------------------------------------
-- Balances
-- ---------------------------------------------------------------------------
create or replace function public.student_fee_paid(p_student_id uuid, p_year_id uuid, p_fee_type text)
returns integer language sql stable security definer set search_path = public as $$
  select coalesce(sum(amount), 0)::integer
  from public.student_course_payments
  where student_id = p_student_id
    and academic_year_id = p_year_id
    and voided_at is null
    and (case when payment_type = 'registration_fee' then 'registration_fee' else 'school_fee' end) = p_fee_type;
$$;

create or replace function public.student_school_total_owed(p_student_id uuid)
returns integer language sql stable security definer set search_path = public as $$
  select case
    when exists (select 1 from public.student_registrations where student_id = p_student_id) then (
      select sum(
        greatest(r.registration_fee - public.student_fee_paid(r.student_id, r.academic_year_id, 'registration_fee'), 0)
        + greatest(r.school_fee - public.student_fee_paid(r.student_id, r.academic_year_id, 'school_fee'), 0)
      )::integer
      from public.student_registrations r where r.student_id = p_student_id
    )
    else greatest(public.school_fee_amount() - public.student_school_total_paid(p_student_id), 0)
  end;
$$;

create or replace view public.v_student_school_payment_summary as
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
where p.role = 'student';

create or replace view public.v_student_fee_balances with (security_invoker = true) as
select
  r.id as registration_id,
  r.student_id,
  r.academic_year_id,
  y.name as year_name,
  y.currency,
  r.registered_at,
  r.notes,
  r.registration_fee,
  x.registration_paid,
  greatest(r.registration_fee - x.registration_paid, 0) as registration_balance,
  r.school_fee,
  x.school_paid,
  greatest(r.school_fee - x.school_paid, 0) as school_balance,
  greatest(r.registration_fee - x.registration_paid, 0)
    + greatest(r.school_fee - x.school_paid, 0) as balance
from public.student_registrations r
join public.academic_years y on y.id = r.academic_year_id
cross join lateral (
  select
    public.student_fee_paid(r.student_id, r.academic_year_id, 'registration_fee') as registration_paid,
    public.student_fee_paid(r.student_id, r.academic_year_id, 'school_fee') as school_paid
) x;

drop view if exists public.v_user_payment_history;
create view public.v_user_payment_history with (security_invoker = true) as
select
  p.id,
  p.student_id as user_id,
  case when p.payment_type = 'registration_fee' then 'registration_fee' else 'school_fee' end as payment_type,
  p.amount, p.currency, p.payment_method, p.reference, p.notes,
  p.operation_date, p.paid_at, p.created_at, p.voided_at,
  row_number() over (
    partition by p.student_id, p.academic_year_id, p.payment_type
    order by p.operation_date, p.created_at, p.id
  )::integer as installment_number,
  p.academic_year_id,
  p.receipt_number
from public.student_course_payments p
where p.voided_at is null
union all
select
  p.id, p.user_id, 'library_fee'::text,
  p.amount, p.currency, p.payment_method, p.reference, p.notes,
  p.operation_date, p.paid_at, p.created_at, p.voided_at,
  row_number() over (partition by p.user_id order by p.operation_date, p.created_at, p.id)::integer,
  null::uuid,
  null::text
from public.library_user_payments p
where p.voided_at is null;

-- ---------------------------------------------------------------------------
-- Actions (admin only). coalesce() matters: the role is NULL for anonymous callers.
-- ---------------------------------------------------------------------------
create or replace function public.require_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  if coalesce(public.current_user_role(), '') <> 'admin' then
    raise exception 'Only admins can do this';
  end if;
end $$;

create or replace function public.set_current_academic_year(p_year_id uuid)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.academic_years set is_current = false where is_current and id <> p_year_id;
  update public.academic_years set is_current = true where id = p_year_id;
end $$;

create or replace function public.register_student(
  p_student_id uuid,
  p_year_id uuid,
  p_registered_at date default current_date,
  p_notes text default null
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_year public.academic_years%rowtype;
  v_first boolean;
  v_id uuid;
begin
  perform public.require_admin();

  -- Serialise per student so two clicks cannot both count as the first registration.
  perform 1 from public.profiles where id = p_student_id and role = 'student' for update;
  if not found then raise exception 'Student not found'; end if;

  select * into v_year from public.academic_years where id = p_year_id;
  if not found then raise exception 'Academic year not found'; end if;

  if exists (select 1 from public.student_registrations
             where student_id = p_student_id and academic_year_id = p_year_id) then
    raise exception 'This student is already registered for %', v_year.name;
  end if;

  v_first := not exists (select 1 from public.student_registrations where student_id = p_student_id);

  insert into public.student_registrations (
    student_id, academic_year_id, registration_fee, school_fee, registered_at, notes, created_by
  ) values (
    p_student_id, p_year_id,
    case when v_first then v_year.registration_fee else 0 end,
    v_year.school_fee, coalesce(p_registered_at, current_date), p_notes, auth.uid()
  ) returning id into v_id;

  -- Payments taken before registrations existed count towards the first year.
  if v_first then
    update public.student_course_payments set academic_year_id = p_year_id
    where student_id = p_student_id and academic_year_id is null;
  end if;

  return v_id;
end $$;

create or replace function public.unregister_student(p_registration_id uuid)
returns void language plpgsql security definer set search_path = public as $$
declare r public.student_registrations%rowtype;
begin
  perform public.require_admin();
  select * into r from public.student_registrations where id = p_registration_id for update;
  if not found then raise exception 'Registration not found'; end if;
  if exists (select 1 from public.student_course_payments
             where student_id = r.student_id and academic_year_id = r.academic_year_id and voided_at is null) then
    raise exception 'Void the payments for this year before removing the registration';
  end if;
  update public.student_course_payments set academic_year_id = null
  where student_id = r.student_id and academic_year_id = r.academic_year_id;
  delete from public.student_registrations where id = p_registration_id;
end $$;

create or replace function public.record_student_fee_payment(
  p_student_id uuid,
  p_year_id uuid,
  p_fee_type text,
  p_amount integer,
  p_payment_method text default 'cash',
  p_reference text default null,
  p_notes text default null,
  p_operation_date timestamptz default now()
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  r public.student_registrations%rowtype;
  v_due integer;
  v_remaining integer;
  v_currency text;
  v_id uuid;
begin
  perform public.require_admin();
  if p_fee_type is null or p_fee_type not in ('registration_fee', 'school_fee') then
    raise exception 'Unknown fee type';
  end if;
  if p_amount is null or p_amount <= 0 then
    raise exception 'Payment amount must be > 0';
  end if;

  -- Row lock: concurrent payments cannot both pass the balance check.
  select * into r from public.student_registrations
  where student_id = p_student_id and academic_year_id = p_year_id for update;
  if not found then raise exception 'Register the student for this year first'; end if;

  v_due := case when p_fee_type = 'registration_fee' then r.registration_fee else r.school_fee end;
  v_remaining := v_due - public.student_fee_paid(p_student_id, p_year_id, p_fee_type);
  if v_remaining <= 0 then raise exception 'This fee is already fully paid'; end if;
  if p_amount > v_remaining then
    raise exception 'Amount % exceeds the remaining balance %', p_amount, v_remaining;
  end if;

  select currency into v_currency from public.academic_years where id = p_year_id;

  insert into public.student_course_payments (
    student_id, academic_year_id, amount, currency, payment_method, reference, notes,
    payment_type, operation_date, paid_at, created_by
  ) values (
    p_student_id, p_year_id, p_amount, v_currency,
    coalesce(nullif(trim(p_payment_method), ''), 'cash'),
    nullif(trim(p_reference), ''), nullif(trim(p_notes), ''),
    p_fee_type, coalesce(p_operation_date, now()), now(), auth.uid()
  ) returning id into v_id;

  return v_id;
end $$;

create or replace function public.void_student_payment(p_payment_id uuid, p_reason text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  if nullif(trim(p_reason), '') is null then raise exception 'Give a reason for cancelling'; end if;
  update public.student_course_payments
  set voided_at = now(), voided_by = auth.uid(), void_reason = trim(p_reason)
  where id = p_payment_id and voided_at is null;
  if not found then raise exception 'Payment not found or already cancelled'; end if;
end $$;

-- Kept for the existing client: pays the oldest year that still has a school-fee balance.
create or replace function public.record_student_school_payment(
  p_student_id uuid,
  p_amount integer,
  p_currency text default 'XAF',
  p_payment_method text default 'cash',
  p_reference text default null,
  p_notes text default null,
  p_operation_date timestamptz default now()
)
returns uuid language plpgsql security definer set search_path = public as $$
declare
  v_year uuid;
  v_remaining integer;
  v_id uuid;
begin
  perform public.require_admin();

  if exists (select 1 from public.student_registrations where student_id = p_student_id) then
    select r.academic_year_id into v_year
    from public.student_registrations r
    where r.student_id = p_student_id
      and r.school_fee > public.student_fee_paid(r.student_id, r.academic_year_id, 'school_fee')
    order by r.registered_at, r.created_at
    limit 1;
    if v_year is null then raise exception 'School fee is already fully paid'; end if;
    return public.record_student_fee_payment(
      p_student_id, v_year, 'school_fee', p_amount,
      p_payment_method, p_reference, p_notes, p_operation_date);
  end if;

  if p_amount is null or p_amount <= 0 then raise exception 'Payment amount must be > 0'; end if;
  if not exists (select 1 from public.profiles where id = p_student_id and role = 'student') then
    raise exception 'Student not found';
  end if;
  v_remaining := public.student_school_total_owed(p_student_id);
  if public.school_fee_amount() > 0 and p_amount > v_remaining then
    raise exception 'Amount % exceeds the remaining balance %', p_amount, v_remaining;
  end if;

  insert into public.student_course_payments (
    student_id, amount, currency, payment_method, reference, notes,
    payment_type, operation_date, paid_at, created_by
  ) values (
    p_student_id, p_amount, coalesce(nullif(trim(p_currency), ''), 'XAF'),
    coalesce(nullif(trim(p_payment_method), ''), 'cash'),
    p_reference, p_notes, 'school_fee', p_operation_date, now(), auth.uid()
  ) returning id into v_id;
  return v_id;
end $$;

create or replace function public.get_payment_receipt(p_payment_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare
  p public.student_course_payments%rowtype;
  v_type text;
  v_due integer;
  v_paid integer;
begin
  select * into p from public.student_course_payments where id = p_payment_id;
  if not found
     or (coalesce(public.current_user_role(), '') <> 'admin' and p.student_id is distinct from auth.uid()) then
    raise exception 'Receipt not found';
  end if;

  v_type := case when p.payment_type = 'registration_fee' then 'registration_fee' else 'school_fee' end;

  select case when v_type = 'registration_fee' then registration_fee else school_fee end into v_due
  from public.student_registrations
  where student_id = p.student_id and academic_year_id = p.academic_year_id;

  -- Total as it stood when this receipt was issued, so reprints match the original.
  select coalesce(sum(amount), 0) into v_paid
  from public.student_course_payments q
  where q.student_id = p.student_id
    and q.academic_year_id is not distinct from p.academic_year_id
    and (case when q.payment_type = 'registration_fee' then 'registration_fee' else 'school_fee' end) = v_type
    and q.voided_at is null
    and (q.operation_date, q.created_at, q.id) <= (p.operation_date, p.created_at, p.id);

  return jsonb_build_object(
    'receipt_number', p.receipt_number,
    'date', p.operation_date,
    'fee_type', v_type,
    'amount', p.amount,
    'currency', p.currency,
    'payment_method', p.payment_method,
    'reference', p.reference,
    'notes', p.notes,
    'fee_due', v_due,
    'paid_to_date', v_paid,
    'balance', case when v_due is null then null else greatest(v_due - v_paid, 0) end,
    'year_name', (select name from public.academic_years where id = p.academic_year_id),
    'student_name', (select trim(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))
                     from public.profiles where id = p.student_id),
    'student_email', (select email from public.profiles where id = p.student_id),
    'received_by', (select trim(coalesce(first_name, '') || ' ' || coalesce(last_name, ''))
                    from public.profiles where id = p.created_by),
    'voided', p.voided_at is not null
  );
end $$;

-- ---------------------------------------------------------------------------
-- Course progress and attendance
-- ---------------------------------------------------------------------------
-- Its own id, not a (student_id, course_id) primary key: that would make the app's
-- course query ambiguous. Databases built with an earlier version: see 013.
create table if not exists public.student_course_progress (
  id uuid primary key default gen_random_uuid(),
  student_id uuid not null references public.profiles(id) on delete cascade,
  course_id uuid not null references public.courses(id) on delete cascade,
  status text not null default 'not_started' check (status in ('not_started', 'in_progress', 'completed')),
  completed_on date,
  extra_sessions_attended integer not null default 0 check (extra_sessions_attended >= 0),
  notes text,
  updated_at timestamptz not null default now(),
  constraint student_course_progress_student_course_key unique (student_id, course_id)
);

create table if not exists public.course_sessions (
  id uuid primary key default gen_random_uuid(),
  course_id uuid not null references public.courses(id) on delete cascade,
  session_date date not null default current_date,
  title text,
  created_at timestamptz not null default now()
);
create index if not exists course_sessions_course_idx on public.course_sessions (course_id, session_date);

create table if not exists public.session_attendance (
  session_id uuid not null references public.course_sessions(id) on delete cascade,
  student_id uuid not null references public.profiles(id) on delete cascade,
  present boolean not null default true,
  primary key (session_id, student_id)
);

create or replace function public.can_manage_course(p_course_id uuid)
returns boolean language sql stable security definer set search_path = public as $$
  select coalesce(public.current_user_role(), '') = 'admin'
    or (coalesce(public.current_user_role(), '') = 'teacher'
        and exists (select 1 from public.courses where id = p_course_id and teacher_id = auth.uid()));
$$;

-- ---------------------------------------------------------------------------
-- Row level security
-- ---------------------------------------------------------------------------
alter table public.academic_years enable row level security;
alter table public.student_registrations enable row level security;
alter table public.student_course_progress enable row level security;
alter table public.course_sessions enable row level security;
alter table public.session_attendance enable row level security;

drop policy if exists academic_years_read on public.academic_years;
create policy academic_years_read on public.academic_years for select to authenticated using (true);
drop policy if exists academic_years_admin on public.academic_years;
create policy academic_years_admin on public.academic_years for all to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');

-- Registrations change only through register_student / unregister_student.
drop policy if exists registrations_read on public.student_registrations;
create policy registrations_read on public.student_registrations for select to authenticated
  using (student_id = auth.uid() or public.current_user_role() = 'admin');

drop policy if exists "student_course_payments_admin_teacher_all" on public.student_course_payments;
drop policy if exists student_payments_admin on public.student_course_payments;
create policy student_payments_admin on public.student_course_payments for all to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');
drop policy if exists student_payments_read on public.student_course_payments;
create policy student_payments_read on public.student_course_payments for select to authenticated
  using (student_id = auth.uid() or public.current_user_role() = 'teacher');

drop policy if exists progress_read on public.student_course_progress;
create policy progress_read on public.student_course_progress for select to authenticated
  using (student_id = auth.uid() or public.can_manage_course(course_id));
drop policy if exists progress_admin on public.student_course_progress;
create policy progress_admin on public.student_course_progress for all to authenticated
  using (public.current_user_role() = 'admin') with check (public.current_user_role() = 'admin');

drop policy if exists sessions_read on public.course_sessions;
create policy sessions_read on public.course_sessions for select to authenticated using (true);
drop policy if exists sessions_manage on public.course_sessions;
create policy sessions_manage on public.course_sessions for all to authenticated
  using (public.can_manage_course(course_id)) with check (public.can_manage_course(course_id));

drop policy if exists attendance_read on public.session_attendance;
create policy attendance_read on public.session_attendance for select to authenticated
  using (student_id = auth.uid() or exists (
    select 1 from public.course_sessions s where s.id = session_id and public.can_manage_course(s.course_id)));
drop policy if exists attendance_manage on public.session_attendance;
create policy attendance_manage on public.session_attendance for all to authenticated
  using (exists (select 1 from public.course_sessions s where s.id = session_id and public.can_manage_course(s.course_id)))
  with check (exists (select 1 from public.course_sessions s where s.id = session_id and public.can_manage_course(s.course_id)));

-- ---------------------------------------------------------------------------
-- Close anonymous access to finance data and functions.
-- ---------------------------------------------------------------------------
revoke all on public.v_student_school_payment_summary, public.v_student_fee_balances,
  public.v_user_payment_history from anon;
grant select on public.v_student_school_payment_summary, public.v_student_fee_balances,
  public.v_user_payment_history to authenticated;

do $$
declare f record;
begin
  for f in
    select p.oid::regprocedure as sig
    from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in (
      'record_student_school_payment', 'record_student_course_payment', 'record_library_user_payment',
      'record_student_fee_payment', 'void_student_payment', 'register_student', 'unregister_student',
      'set_current_academic_year', 'get_payment_receipt', 'set_school_fee_amount', 'set_library_fee_amount',
      'set_payment_collection_mode', 'set_access_blocking_mode', 'set_user_resource_access',
      'set_subscription_payments_enabled', 'student_fee_paid', 'student_school_total_paid',
      'student_school_total_owed', 'student_course_total_owed', 'require_admin')
  loop
    execute format('revoke execute on function %s from public, anon', f.sig);
    execute format('grant execute on function %s to authenticated, service_role', f.sig);
  end loop;
end $$;

notify pgrst, 'reload schema';
