-- =============================================================================
-- Orange Money and MTN Mobile Money as separate payment methods.
-- 'mobile_money' stays valid so that older payments keep their value.
-- Safe to re-run.
-- =============================================================================

do $$
declare t text;
begin
  foreach t in array array['student_course_payments', 'library_user_payments', 'student_fee_payments'] loop
    if to_regclass('public.' || t) is not null then
      execute format('alter table public.%I drop constraint if exists %I', t, t || '_payment_method_check');
      execute format(
        'alter table public.%I add constraint %I check (payment_method in '
        || '(''cash'', ''orange_money'', ''mtn_momo'', ''mobile_money'', ''bank_transfer'', ''card'', ''other''))',
        t, t || '_payment_method_check');
    end if;
  end loop;
end $$;
