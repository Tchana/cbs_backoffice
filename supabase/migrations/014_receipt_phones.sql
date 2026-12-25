-- =============================================================================
-- Receipts show the client's phone and the phone that received the money.
-- Run after 008. Safe to re-run.
-- =============================================================================

alter table public.student_course_payments add column if not exists receiver_phone text;

create or replace function public.set_payment_receiver_phone(p_payment_id uuid, p_phone text)
returns void language plpgsql security definer set search_path = public as $$
begin
  perform public.require_admin();
  update public.student_course_payments
  set receiver_phone = nullif(trim(p_phone), '')
  where id = p_payment_id;
  if not found then raise exception 'Payment not found'; end if;
end $$;

-- Falls back to the phone on the profile of whoever recorded the payment.
create or replace function public.get_payment_phones(p_payment_id uuid)
returns jsonb language plpgsql stable security definer set search_path = public as $$
declare p public.student_course_payments%rowtype;
begin
  select * into p from public.student_course_payments where id = p_payment_id;
  if not found
     or (coalesce(public.current_user_role(), '') <> 'admin' and p.student_id is distinct from auth.uid()) then
    raise exception 'Receipt not found';
  end if;
  return jsonb_build_object(
    'student_phone', (select phone from public.profiles where id = p.student_id),
    'receiver_phone', coalesce(p.receiver_phone, (select phone from public.profiles where id = p.created_by))
  );
end $$;

revoke execute on function public.set_payment_receiver_phone(uuid, text), public.get_payment_phones(uuid) from public, anon;
grant execute on function public.set_payment_receiver_phone(uuid, text), public.get_payment_phones(uuid) to authenticated, service_role;

notify pgrst, 'reload schema';
