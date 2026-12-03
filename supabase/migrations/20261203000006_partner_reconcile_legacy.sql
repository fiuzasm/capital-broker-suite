-- Keep legacy accounting authoritative for documented legacy cases and fence automatic duplicates.
create table capital_private.partner_legacy_cases (
  opportunity_id uuid primary key references capital_private.partner_opportunities(id),
  legacy_lead uuid not null unique references public.leads(id),
  documented_by uuid not null references auth.users(id),
  evidence text not null check(length(evidence) between 8 and 240),
  documented_at timestamptz not null default clock_timestamp()
);
alter table capital_private.partner_legacy_cases enable row level security;
revoke all on capital_private.partner_legacy_cases from public,anon,authenticated,service_role;

create function capital_private.partner_legacy_lock(p_legacy uuid) returns void
language sql set search_path='' as $$
  select pg_advisory_xact_lock(hashtextextended('partner-legacy-lead:'||p_legacy,0))
$$;
revoke all on function capital_private.partner_legacy_lock(uuid) from public,anon,authenticated,service_role;

create function public.partner_reconcile_legacy(p_opportunity uuid,p_legacy uuid,p_evidence text) returns boolean
language plpgsql security definer set search_path='' as $$
declare v_actor uuid := capital_private.partner_actor(true,true);
begin
  if not capital_private.partner_enabled('commissions') then raise insufficient_privilege; end if;
  perform from capital_private.partner_opportunities where id=p_opportunity for update;
  if not found then raise invalid_parameter_value; end if;
  perform capital_private.partner_legacy_lock(p_legacy);
  if exists(select from capital_private.partner_commissions
    where opportunity_id=p_opportunity and recognized_at is not null) then
    raise exception 'recognized_case_requires_financial_reconciliation' using errcode='PT409';
  end if;
  insert into capital_private.partner_legacy_cases(opportunity_id,legacy_lead,documented_by,evidence)
    values(p_opportunity,p_legacy,v_actor,trim(p_evidence))
    on conflict(opportunity_id) do nothing;
  if not found then
    if exists(select from capital_private.partner_legacy_cases where opportunity_id=p_opportunity and legacy_lead=p_legacy
      and evidence=trim(p_evidence)) then return false; end if;
    raise exception 'legacy_case_conflict' using errcode='PT409';
  end if;
  update capital_private.partner_opportunities set legacy_checked_at=null where id=p_opportunity;
  insert into capital_private.partner_opportunity_history(opportunity_id,actor,action,detail)
    values(p_opportunity,v_actor,'legacy_case_linked',jsonb_build_object('evidence',trim(p_evidence),'legacy_lead',p_legacy));
  return true;
end $$;
revoke all on function public.partner_reconcile_legacy(uuid,uuid,text) from public,anon,authenticated,service_role;
grant execute on function public.partner_reconcile_legacy(uuid,uuid,text) to authenticated;

create function capital_private.partner_guard_new_commission() returns trigger
language plpgsql security definer set search_path='' as $$
declare
  v_ref uuid;
  v_op capital_private.partner_opportunities;
begin
  if new.recognized_at is null then return new; end if;
  if tg_op='UPDATE' and old.recognized_at is not null then return new; end if;
  select * into strict v_op from capital_private.partner_opportunities where id=new.opportunity_id for update;
  for v_ref in select distinct ref from unnest(array[v_op.case_reference,v_op.request_reference]) ref
    where ref is not null order by ref
  loop
    perform capital_private.partner_legacy_lock(v_ref);
  end loop;
  if exists(select from capital_private.partner_legacy_cases where opportunity_id=new.opportunity_id)
    or exists(select from public.commissions where lead_id in (v_op.case_reference,v_op.request_reference))
    or exists(select from public.leads where id in (v_op.case_reference,v_op.request_reference))
    or exists(select from public.credit_opportunities where id in (v_op.case_reference,v_op.request_reference)
      or source_opportunity_id in (v_op.case_reference,v_op.request_reference))
  then raise exception 'legacy_case' using errcode='PT409'; end if;
  return new;
end $$;
revoke all on function capital_private.partner_guard_new_commission() from public,anon,authenticated,service_role;
create trigger partner_guard_new_commission
  before insert or update of recognized_at on capital_private.partner_commissions
  for each row execute function capital_private.partner_guard_new_commission();

create function capital_private.partner_guard_legacy_commission() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  if new.lead_id is null then return new; end if;
  perform capital_private.partner_legacy_lock(new.lead_id);
  if exists (
    select from capital_private.partner_opportunities o join capital_private.partner_commissions c on c.opportunity_id=o.id
      where c.recognized_at is not null and new.lead_id in (o.case_reference,o.request_reference)
  ) then raise exception 'partner_case_already_recognized' using errcode='PT409'; end if;
  return new;
end $$;
revoke all on function capital_private.partner_guard_legacy_commission() from public,anon,authenticated,service_role;
create trigger partner_guard_legacy_commission before insert or update of lead_id on public.commissions
  for each row execute function capital_private.partner_guard_legacy_commission();
