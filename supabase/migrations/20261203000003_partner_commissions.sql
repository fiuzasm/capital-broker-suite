-- Monetary amounts and rates are stored and calculated as decimals. Receipts are explicit economic evidence.
create table capital_private.partner_rule_templates (
  product text not null references capital_private.partner_credit_products,
  name text not null,
  min_gross_pct numeric(7,4) not null,
  max_gross_pct numeric(7,4) not null,
  deduction_pct numeric(7,4) not null,
  partner_pct numeric(7,4) not null,
  status text not null default 'draft' check (status='draft'),
  primary key(product,name)
);
insert into capital_private.partner_rule_templates(product,name,min_gross_pct,max_gross_pct,deduction_pct,partner_pct) values
  ('home_equity','Referência comercial',3,5,16.33,25),
  ('real_estate_purchase_financing','Referência comercial',1,1,16.33,25);

create table capital_private.partner_commission_rules (
  id uuid primary key default gen_random_uuid(),
  agreement_reference text not null check(char_length(agreement_reference) between 8 and 240),
  product text not null references capital_private.partner_credit_products,
  organization uuid,
  beneficiary_id uuid references capital_private.partner_beneficiaries,
  version integer not null check (version > 0),
  valid_from timestamptz not null,
  valid_until timestamptz not null check (valid_until>valid_from),
  basis text not null check (basis in ('credit','received','fixed')),
  gross_pct numeric(7,4) check (gross_pct between 0 and 100),
  fixed_gross numeric(15,2) check (fixed_gross between 0.01 and 9999999999999.99),
  deduction_pct numeric(7,4) not null check (deduction_pct between 0 and 100),
  fixed_deduction numeric(15,2) not null default 0 check (fixed_deduction between 0 and 9999999999999.99),
  partner_pct numeric(7,4) not null check (partner_pct between 0 and 100),
  minimum_credit numeric(15,2) check (minimum_credit between 0 and 9999999999999.99),
  maximum_credit numeric(15,2) check (maximum_credit between 0.01 and 9999999999999.99 and maximum_credit>=minimum_credit),
  recognition_event text not null check (recognition_event in ('revenue_recognized','revenue_received')),
  rounding text not null check (rounding in ('half_up','floor','half_even')),
  reversal_policy text not null check (reversal_policy in ('manual','proportional')),
  terms text not null check (char_length(terms) between 8 and 1000),
  created_by uuid not null references auth.users,
  created_at timestamptz not null default clock_timestamp(),
  approved_by uuid references auth.users,
  approved_at timestamptz,
  approval_reference text,
  revoked_by uuid references auth.users,
  revoked_at timestamptz,
  revocation_reference text,
  unique (agreement_reference,product,version),
  check ((basis='credit')=(gross_pct is not null) and (basis='fixed')=(fixed_gross is not null)),
  check (basis<>'received' or recognition_event='revenue_received')
);
create table capital_private.partner_commissions (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references capital_private.partner_opportunities,
  beneficiary_id uuid not null references capital_private.partner_beneficiaries,
  rule_id uuid not null references capital_private.partner_commission_rules,
  economic_event uuid references capital_private.partner_economic_events,
  state text not null check(state in ('estimated','recognized','awaiting_condition','payable',
    'payment_review','paid','disputed','cancelled','reversed')),
  calculated_amount numeric(15,2) not null check (calculated_amount between 0 and 9999999999999.99),
  snapshot jsonb not null,
  created_by uuid not null references auth.users,
  created_at timestamptz not null default clock_timestamp(),
  recognized_at timestamptz,
  payment_requested_by uuid references auth.users,
  unique(opportunity_id,beneficiary_id)
);
create table capital_private.partner_commission_entries (
  id bigint generated always as identity primary key,
  commission_id uuid not null references capital_private.partner_commissions,
  action text not null,
  amount numeric(15,2) not null,
  state text not null,
  evidence_key uuid not null,
  evidence text not null check(char_length(evidence) between 8 and 240),
  actor uuid not null references auth.users,
  calculation_snapshot jsonb,
  request jsonb not null,
  period date not null default (clock_timestamp() at time zone 'UTC')::date,
  recorded_at timestamptz not null default clock_timestamp(),
  unique(commission_id,action,evidence_key)
);
create unique index partner_payment_once on capital_private.partner_commission_entries(commission_id) where action='payment';
create unique index partner_payment_evidence_once on capital_private.partner_commission_entries(evidence_key) where action='payment';
create unique index partner_payment_document_once on capital_private.partner_commission_entries(lower(btrim(evidence))) where action='payment';
create table capital_private.partner_period_closings (
  period date primary key check (extract(day from period)=1),
  evidence text not null check(char_length(evidence) between 8 and 240),
  closed_by uuid not null references auth.users,
  closed_at timestamptz not null default clock_timestamp()
);

create function capital_private.partner_round(p_amount numeric,p_rule text) returns numeric
language sql immutable strict set search_path = '' as $$
  select case
    when p_rule='floor' then floor(p_amount*100)/100
    when p_rule='half_even' and mod(p_amount*100,1)=0.5 and mod(floor(p_amount*100),2)=0
      then floor(p_amount*100)/100
    else round(p_amount,2) end
$$;

create function capital_private.partner_calculation(p_rule capital_private.partner_commission_rules,
    p_credit numeric,p_received numeric,p_allocation integer) returns jsonb
language plpgsql stable set search_path = '' as $$
declare v_gross numeric; v_deduction numeric; v_net numeric; v_fee numeric; v_total_fee numeric;
begin
  v_gross := capital_private.partner_round(case p_rule.basis
    when 'credit' then p_credit*p_rule.gross_pct/100
    when 'received' then p_received
    when 'fixed' then p_rule.fixed_gross end,p_rule.rounding);
  if v_gross is null then return null; end if;
  v_deduction := least(v_gross,capital_private.partner_round(
    v_gross*p_rule.deduction_pct/100+p_rule.fixed_deduction,p_rule.rounding));
  v_net := v_gross-v_deduction;
  v_total_fee := capital_private.partner_round(v_net*p_rule.partner_pct/100,p_rule.rounding);
  -- Floor the allocated share of the rounded pool to prevent cent over-allocation across beneficiaries.
  v_fee := floor(v_total_fee*p_allocation/100)/100;
  return jsonb_build_object('credit',p_credit,'gross',v_gross,'deduction',v_deduction,'net',v_net,
    'commission',v_fee,'retained',v_net-v_total_fee,'allocation_bps',p_allocation,
    'rule',to_jsonb(p_rule));
end $$;

create function public.partner_rule_action(p_action text,p_id uuid,p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := capital_private.partner_actor(true,true);
  v_rule capital_private.partner_commission_rules;
  v_reference text := nullif(btrim(p_data->>'evidence'),'');
  v_agreement text := btrim(p_data->>'agreement_reference');
  v_product text := p_data->>'product';
begin
  if not capital_private.partner_enabled('commissions') then raise insufficient_privilege; end if;
  if p_action='draft' then
    if v_agreement is null or v_product is null then raise invalid_parameter_value; end if;
    perform pg_advisory_xact_lock(hashtextextended('partner-rule:'||v_agreement||':'||v_product,0));
    insert into capital_private.partner_commission_rules(agreement_reference,product,version,organization,
      beneficiary_id,valid_from,valid_until,basis,gross_pct,fixed_gross,deduction_pct,fixed_deduction,
      partner_pct,minimum_credit,maximum_credit,recognition_event,rounding,reversal_policy,terms,created_by)
    values(v_agreement,v_product,(select coalesce(max(version),0)+1 from capital_private.partner_commission_rules
      where agreement_reference=v_agreement and product=v_product),(p_data->>'organization')::uuid,
      (p_data->>'beneficiary_id')::uuid,(p_data->>'valid_from')::timestamptz,(p_data->>'valid_until')::timestamptz,
      p_data->>'basis',(p_data->>'gross_pct')::numeric,(p_data->>'fixed_gross')::numeric,
      (p_data->>'deduction_pct')::numeric,coalesce((p_data->>'fixed_deduction')::numeric,0),
      (p_data->>'partner_pct')::numeric,(p_data->>'minimum_credit')::numeric,(p_data->>'maximum_credit')::numeric,
      p_data->>'recognition_event',p_data->>'rounding',p_data->>'reversal_policy',p_data->>'terms',v_actor)
    returning * into v_rule;
    return v_rule.id;
  end if;
  if char_length(coalesce(v_reference,'')) not between 8 and 240 then raise invalid_parameter_value; end if;
  select * into strict v_rule from capital_private.partner_commission_rules where id=p_id;
  perform pg_advisory_xact_lock(hashtextextended('partner-rule:'||v_rule.agreement_reference||':'||v_rule.product,0));
  select * into strict v_rule from capital_private.partner_commission_rules where id=p_id for update;
  if p_action='approve' and v_rule.approved_by is null and v_rule.created_by<>v_actor and v_rule.valid_until>now() then
    if exists(select from capital_private.partner_commission_rules r where r.agreement_reference=v_rule.agreement_reference
      and r.product=v_rule.product and r.approved_by is not null and r.revoked_at is null and
      tstzrange(r.valid_from,r.valid_until,'[)') && tstzrange(v_rule.valid_from,v_rule.valid_until,'[)'))
    then raise exception 'overlapping_rules' using errcode='PT409'; end if;
    update capital_private.partner_commission_rules set approved_at=clock_timestamp(),approved_by=v_actor,
      approval_reference=v_reference where id=p_id;
  elsif p_action='revoke' and v_rule.approved_by is not null and v_rule.revoked_at is null then
    update capital_private.partner_commission_rules set revoked_at=clock_timestamp(),revoked_by=v_actor,
      revocation_reference=v_reference where id=p_id;
  else raise invalid_parameter_value; end if;
  return p_id;
end $$;

create function public.partner_commission_action(p_opportunity uuid,p_beneficiary uuid,p_action text,p_data jsonb)
returns uuid language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := capital_private.partner_actor(true,true);
  v_op capital_private.partner_opportunities;
  v_rule capital_private.partner_commission_rules;
  v_comm capital_private.partner_commissions;
  v_event capital_private.partner_economic_events;
  v_entry capital_private.partner_commission_entries;
  v_key uuid := (p_data->>'evidence_key')::uuid;
  v_evidence text := btrim(p_data->>'evidence');
  v_basis numeric;
  v_credit numeric;
  v_allocation integer;
  v_agreement text;
  v_snapshot jsonb;
  v_state text;
  v_amount numeric(15,2) := 0;
  v_available numeric(15,2);
  v_paid boolean;
begin
  if not capital_private.partner_enabled('commissions') then raise insufficient_privilege; end if;
  if v_key is null or char_length(coalesce(v_evidence,'')) not between 8 and 240 then raise invalid_parameter_value; end if;
  select * into strict v_op from capital_private.partner_opportunities where id=p_opportunity for update;
  select * into v_comm from capital_private.partner_commissions
    where opportunity_id=p_opportunity and beneficiary_id=p_beneficiary for update;
  select * into v_entry from capital_private.partner_commission_entries
    where commission_id=v_comm.id and action=p_action and evidence_key=v_key;
  if found then
    if v_entry.request is distinct from p_data then raise exception 'evidence_conflict' using errcode='PT409'; end if;
    return v_comm.id;
  end if;
  if p_action in ('estimate','recognize') then
    if v_comm.id is not null and v_comm.state<>'estimated' then raise invalid_parameter_value; end if;
    if exists(select from capital_private.partner_attribution_claims where opportunity_id=p_opportunity and decision is null)
      or exists(select from capital_private.partner_economic_events
        where opportunity_id=p_opportunity and event in ('cancelled','revenue_reversed'))
    then raise insufficient_privilege; end if;
    select e.allocation_bps,b.agreement_reference into strict v_allocation,v_agreement
      from capital_private.partner_entitlements e join capital_private.partner_beneficiaries b on b.id=e.beneficiary_id
      where e.opportunity_id=p_opportunity and e.beneficiary_id=p_beneficiary;
    select * into strict v_rule from capital_private.partner_commission_rules where id=(p_data->>'rule_id')::uuid for share;
    if v_rule.product<>v_op.product or v_rule.agreement_reference<>v_agreement or
      (v_rule.organization is not null and v_rule.organization<>v_op.organization) or
      (v_rule.beneficiary_id is not null and v_rule.beneficiary_id<>p_beneficiary)
    then raise invalid_parameter_value; end if;
    select * into v_event from capital_private.partner_economic_events where opportunity_id=p_opportunity
      and event=v_rule.recognition_event;
    if p_action='recognize' and (v_op.legacy_checked_at is null or v_rule.approved_by is null or v_rule.revoked_at is not null
      or v_event.id is null or v_event.occurred_at<v_rule.valid_from or v_event.occurred_at>=v_rule.valid_until)
    then raise insufficient_privilege; end if;
    select amount into v_basis from capital_private.partner_economic_events
      where opportunity_id=p_opportunity and event='revenue_received';
    select amount into v_credit from capital_private.partner_economic_events
      where opportunity_id=p_opportunity and event='disbursed';
    v_credit := coalesce(v_credit,v_op.requested_amount);
    if v_credit<coalesce(v_rule.minimum_credit,v_credit) or v_credit>coalesce(v_rule.maximum_credit,v_credit)
    then raise invalid_parameter_value; end if;
    v_snapshot := capital_private.partner_calculation(v_rule,v_credit,v_basis,v_allocation);
    if v_snapshot is null or (v_snapshot->>'commission')::numeric<=0 then raise invalid_parameter_value; end if;
    v_state := case p_action when 'recognize' then 'recognized' else 'estimated' end;
    insert into capital_private.partner_commissions(opportunity_id,beneficiary_id,rule_id,economic_event,state,
      calculated_amount,snapshot,created_by,recognized_at)
    values(p_opportunity,p_beneficiary,v_rule.id,v_event.id,v_state,(v_snapshot->>'commission')::numeric,
      v_snapshot,v_actor,case when p_action='recognize' then clock_timestamp() end)
    on conflict(opportunity_id,beneficiary_id) do update set rule_id=excluded.rule_id,economic_event=excluded.economic_event,
      state=excluded.state,calculated_amount=excluded.calculated_amount,snapshot=excluded.snapshot,recognized_at=excluded.recognized_at
      where partner_commissions.state='estimated'
    returning * into strict v_comm;
    if p_action='recognize' then v_amount:=v_comm.calculated_amount; end if;
  else
    if v_comm.id is null then raise invalid_parameter_value; end if;
    v_state := v_comm.state;
    select exists(select from capital_private.partner_commission_entries where commission_id=v_comm.id and action='payment'),
      greatest(0,v_comm.calculated_amount-coalesce(sum(-amount) filter(where action in ('cancel','reverse')),0))
      into v_paid,v_available from capital_private.partner_commission_entries where commission_id=v_comm.id;
    if p_action='await_payment' and v_state='recognized' then v_state:='awaiting_condition';
    elsif p_action='payable' and v_state in ('recognized','awaiting_condition','disputed')
      and v_comm.recognized_at is not null and not v_paid and v_available>0
      and exists(select from capital_private.partner_economic_events where opportunity_id=p_opportunity and event='revenue_received')
      and not exists(select from capital_private.partner_economic_events where opportunity_id=p_opportunity
        and event in ('cancelled','revenue_reversed'))
      and not exists(select from capital_private.partner_attribution_claims where opportunity_id=p_opportunity and decision is null)
    then v_state:='payable';
    elsif p_action='payment_review' and v_state='payable' then
      v_state:='payment_review';
      update capital_private.partner_commissions set payment_requested_by=v_actor where id=v_comm.id;
    elsif p_action='payment' and v_state='payment_review' and not v_paid and v_available>0
      and v_comm.payment_requested_by<>v_actor and not exists(select from capital_private.partner_economic_events
        where opportunity_id=p_opportunity and event in ('cancelled','revenue_reversed'))
      and not exists(select from capital_private.partner_attribution_claims where opportunity_id=p_opportunity and decision is null)
    then v_state:='paid'; v_amount:=-v_available;
    elsif p_action='dispute' and v_state in ('recognized','awaiting_condition','payable','payment_review','paid')
    then v_state:='disputed';
    elsif p_action='cancel' and not v_paid and v_state not in ('cancelled','reversed') then
      v_state:='cancelled';
      if v_comm.recognized_at is not null then v_amount:=-v_available; end if;
    elsif p_action='reverse' and v_comm.recognized_at is not null and v_state not in ('cancelled','reversed') then
      select * into strict v_event from capital_private.partner_economic_events where opportunity_id=p_opportunity
        and event='revenue_reversed' and evidence_key=v_key;
      if v_comm.snapshot#>>'{rule,reversal_policy}'='proportional' then
        select amount into strict v_basis from capital_private.partner_economic_events
          where opportunity_id=p_opportunity and event='revenue_received';
        v_amount:=-least(v_available,capital_private.partner_round(
          v_comm.calculated_amount*v_event.amount/v_basis,v_comm.snapshot#>>'{rule,rounding}'));
      else
        if (p_data->>'amount')::numeric<>round((p_data->>'amount')::numeric,2) then raise invalid_parameter_value; end if;
        v_amount:=-(p_data->>'amount')::numeric;
      end if;
      if v_amount is null or v_amount::text='NaN' or v_amount>=0 or -v_amount>v_available then raise invalid_parameter_value; end if;
      v_state:=case when -v_amount=v_available then 'reversed' else 'disputed' end;
    else raise invalid_parameter_value; end if;
    update capital_private.partner_commissions set state=v_state where id=v_comm.id;
  end if;
  insert into capital_private.partner_commission_entries(commission_id,action,amount,state,evidence_key,evidence,actor,calculation_snapshot,request)
    values(v_comm.id,p_action,v_amount,v_state,v_key,v_evidence,v_actor,v_snapshot,p_data);
  return v_comm.id;
end $$;

create function public.partner_close_period(p_period date,p_evidence text) returns void
language plpgsql security definer set search_path = '' as $$
declare v_actor uuid := capital_private.partner_actor(true,true);
begin
  if not capital_private.partner_enabled('commissions') or p_period>=date_trunc('month',now() at time zone 'UTC')::date
  then raise insufficient_privilege; end if;
  insert into capital_private.partner_period_closings(period,evidence,closed_by)
    values(p_period,p_evidence,v_actor);
end $$;

revoke all on capital_private.partner_rule_templates,capital_private.partner_commission_rules,
  capital_private.partner_commissions,capital_private.partner_commission_entries,
  capital_private.partner_period_closings from public,anon,authenticated,service_role;
alter table capital_private.partner_rule_templates enable row level security;
alter table capital_private.partner_commission_rules enable row level security;
alter table capital_private.partner_commissions enable row level security;
alter table capital_private.partner_commission_entries enable row level security;
alter table capital_private.partner_period_closings enable row level security;
revoke execute on function public.partner_rule_action(text,uuid,jsonb),public.partner_commission_action(uuid,uuid,text,jsonb),
  public.partner_close_period(date,text) from public,anon,service_role;
grant execute on function public.partner_rule_action(text,uuid,jsonb),public.partner_commission_action(uuid,uuid,text,jsonb),
  public.partner_close_period(date,text) to authenticated;
