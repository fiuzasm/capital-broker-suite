-- Opportunity attribution, economic events and clearing evidence are independent of the servicing assignee.
create table capital_private.partner_opportunities (
  id uuid primary key default gen_random_uuid(),
  case_reference uuid not null unique,
  product text not null references capital_private.partner_credit_products,
  origin_partner uuid not null,
  organization uuid not null,
  origin_subject uuid not null,
  origin text not null check (origin in ('partner_portal','fcc_imob')),
  site_reference uuid,
  property_reference uuid,
  campaign_reference uuid,
  simulation_reference uuid,
  request_reference uuid,
  assigned_to uuid references auth.users,
  requested_amount numeric(15,2) not null check (requested_amount between 0.01 and 9999999999999.99),
  legacy_checked_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  foreign key(origin_partner,organization) references capital_private.commercial_partners(id,organization)
);
create index partner_opportunities_origin on capital_private.partner_opportunities(origin_partner,created_at desc,id);

create table capital_private.partner_referral_inbox (
  event_id uuid primary key,
  partner_id uuid not null references capital_private.commercial_partners,
  request jsonb not null,
  result jsonb not null,
  received_at timestamptz not null default clock_timestamp()
);
create table capital_private.partner_attribution_claims (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references capital_private.partner_opportunities,
  claimant uuid not null references capital_private.commercial_partners,
  evidence text,
  reviewed_by uuid references auth.users,
  decision text check (decision in ('confirmed','denied','duplicate')),
  decided_at timestamptz,
  created_at timestamptz not null default clock_timestamp(),
  unique (opportunity_id,claimant)
);
create table capital_private.partner_beneficiaries (
  id uuid primary key default gen_random_uuid(),
  partner_id uuid references capital_private.commercial_partners,
  name text not null check (char_length(name) between 2 and 160),
  agreement_reference text not null check (char_length(agreement_reference) between 8 and 240),
  registered_by uuid not null references auth.users,
  created_at timestamptz not null default clock_timestamp(),
  unique (agreement_reference)
);
create table capital_private.partner_beneficiary_access (
  beneficiary_id uuid references capital_private.partner_beneficiaries,
  subject uuid,
  active boolean not null,
  primary key(beneficiary_id,subject)
);
create table capital_private.partner_entitlements (
  opportunity_id uuid references capital_private.partner_opportunities,
  beneficiary_id uuid references capital_private.partner_beneficiaries,
  allocation_bps integer not null check (allocation_bps between 1 and 10000),
  evidence text not null check (char_length(evidence) between 8 and 240),
  assigned_by uuid not null references auth.users,
  assigned_at timestamptz not null default clock_timestamp(),
  primary key(opportunity_id,beneficiary_id)
);
create table capital_private.partner_economic_events (
  id uuid primary key default gen_random_uuid(),
  opportunity_id uuid not null references capital_private.partner_opportunities,
  event text not null check (event in ('analysis','proposal','approved','contracted','disbursed',
    'revenue_recognized','revenue_received','cancelled','revenue_reversed')),
  amount numeric(15,2) not null check (amount between 0 and 9999999999999.99),
  evidence text not null check (char_length(evidence) between 8 and 240),
  evidence_key uuid not null,
  actor uuid not null references auth.users,
  occurred_at timestamptz not null,
  recorded_at timestamptz not null default clock_timestamp(),
  unique(event,evidence_key)
);
create unique index partner_event_once on capital_private.partner_economic_events(opportunity_id,event)
  where event <> 'revenue_reversed';
create index partner_event_history on capital_private.partner_economic_events(opportunity_id,recorded_at,id);
create table capital_private.partner_opportunity_history (
  id bigint generated always as identity primary key,
  opportunity_id uuid not null references capital_private.partner_opportunities,
  actor uuid not null references auth.users,
  action text not null,
  detail jsonb not null,
  occurred_at timestamptz not null default clock_timestamp()
);

create function capital_private.partner_external(p_environment text,p_organization uuid,p_subject uuid,p_scope text)
returns uuid language sql stable security definer set search_path = '' as $$
  select p.id from capital_private.commercial_partners p
  join capital_private.partner_funnel f on f.lead_id=p.lead_id
  join capital_private.partner_access a on a.partner_id=p.id and a.subject=p_subject
  where p.issuer='fcc_imob' and p.environment=p_environment and p.organization=p_organization
    and case p_scope
      when 'refer' then a.can_refer and f.stage='active' and capital_private.partner_enabled('opportunities')
      when 'read' then a.can_read and f.stage='active' and capital_private.partner_enabled('projections')
      when 'statement' then a.can_statement and f.stage in ('active','suspended','ended')
        and capital_private.partner_enabled('statements')
      else false end
$$;

create function public.partner_receive_referral(p_environment text,p_org uuid,p_subject uuid,p_event uuid,p_data jsonb)
returns jsonb language plpgsql security definer set search_path = '' as $$
declare
  v_partner uuid := capital_private.partner_external(p_environment,p_org,p_subject,'refer');
  v_ref uuid := (p_data->>'case_reference')::uuid;
  v_product text := p_data->>'product';
  v_origin text := p_data->>'origin';
  v_amount numeric := (p_data->>'requested_amount')::numeric;
  v_opportunity capital_private.partner_opportunities;
  v_existing capital_private.partner_referral_inbox;
  v_result jsonb;
begin
  if v_partner is null then raise insufficient_privilege; end if;
  -- Lock the partner's state until commit so suspension and new referrals have a defined order.
  perform 1 from capital_private.partner_funnel f join capital_private.commercial_partners p on p.lead_id=f.lead_id
    join capital_private.partner_access a on a.partner_id=p.id and a.subject=p_subject
    where p.id=v_partner and f.stage='active' and a.can_refer for share of f,a;
  if not found then raise insufficient_privilege; end if;
  if v_ref is null or v_amount is null or v_amount<=0 or v_amount<>round(v_amount,2)
     or v_origin is null or v_origin not in ('partner_portal','fcc_imob')
     or not exists(select from capital_private.partner_products where partner_id=v_partner and product=v_product)
  then raise invalid_parameter_value; end if;

  perform pg_advisory_xact_lock(hashtextextended('partner-referral:' || p_event::text,0));
  select * into v_existing from capital_private.partner_referral_inbox where event_id=p_event;
  if found then
    if (v_existing.partner_id,v_existing.request) is distinct from (v_partner,p_data) then
      raise exception 'event_conflict' using errcode='PT409';
    end if;
    return v_existing.result;
  end if;

  insert into capital_private.partner_opportunities(case_reference,product,origin_partner,organization,
    origin_subject,origin,requested_amount,site_reference,property_reference,campaign_reference,
    simulation_reference,request_reference)
  values(v_ref,v_product,v_partner,p_org,p_subject,v_origin,v_amount,(p_data->>'site_reference')::uuid,
    (p_data->>'property_reference')::uuid,(p_data->>'campaign_reference')::uuid,
    (p_data->>'simulation_reference')::uuid,(p_data->>'request_reference')::uuid)
  on conflict(case_reference) do nothing returning * into v_opportunity;
  if not found then
    select * into strict v_opportunity from capital_private.partner_opportunities where case_reference=v_ref for update;
    if v_opportunity.origin_partner<>v_partner or v_opportunity.product<>v_product
       or v_opportunity.requested_amount<>v_amount then
      insert into capital_private.partner_attribution_claims(opportunity_id,claimant)
        values(v_opportunity.id,v_partner) on conflict do nothing;
      -- Every accepted event returns a receipt of identical shape, including competing claims.
    end if;
  end if;
  v_result := jsonb_build_object('version',1,'type','partner.referral.received.v1','event_id',p_event);
  insert into capital_private.partner_referral_inbox values(p_event,v_partner,p_data,v_result,clock_timestamp());
  return v_result;
end $$;

create function public.partner_operation_action(p_opportunity uuid,p_action text,p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := capital_private.partner_actor(true,p_action in ('entitlement','economic','beneficiary_access','beneficiary','clear_legacy'));
  v_operation capital_private.partner_opportunities;
  v_event capital_private.partner_economic_events;
  v_type text := p_data->>'event';
  v_required text;
  v_amount numeric := (p_data->>'amount')::numeric;
  v_evidence text := btrim(p_data->>'evidence');
  v_at timestamptz := (p_data->>'occurred_at')::timestamptz;
  v_return uuid;
begin
  if not capital_private.partner_enabled('opportunities') or char_length(coalesce(v_evidence,'')) not between 8 and 240
  then raise insufficient_privilege; end if;
  if p_action='beneficiary' then
    insert into capital_private.partner_beneficiaries(partner_id,name,agreement_reference,registered_by)
      values((p_data->>'partner_id')::uuid,p_data->>'name',v_evidence,v_actor) returning id into v_return;
    return v_return;
  end if;
  if p_action='beneficiary_access' then
    if not exists(select from capital_private.partner_beneficiaries b
      join capital_private.partner_access a on a.partner_id=b.partner_id and a.can_statement
      where b.id=(p_data->>'beneficiary')::uuid and a.subject=(p_data->>'subject')::uuid)
    then raise insufficient_privilege; end if;
    insert into capital_private.partner_beneficiary_access(beneficiary_id,subject,active)
      values((p_data->>'beneficiary')::uuid,(p_data->>'subject')::uuid,(p_data->>'active')::boolean)
    on conflict(beneficiary_id,subject) do update set active=excluded.active;
    return (p_data->>'beneficiary')::uuid;
  end if;
  select * into strict v_operation from capital_private.partner_opportunities where id=p_opportunity for update;
  if p_action='assign' then
    if not capital_private.partner_is_operator((p_data->>'user_id')::uuid) then raise invalid_parameter_value; end if;
    update capital_private.partner_opportunities set assigned_to=(p_data->>'user_id')::uuid where id=p_opportunity;
  elsif p_action='resolve_claim' then
    update capital_private.partner_attribution_claims set reviewed_by=v_actor,evidence=v_evidence,
      decision=p_data->>'decision',decided_at=clock_timestamp()
    where id=(p_data->>'claim_id')::uuid and opportunity_id=p_opportunity and decision is null;
    if not found or p_data->>'decision' is null then raise invalid_parameter_value; end if;
  elsif p_action='clear_legacy' then
    if exists(select from public.credit_opportunities c where c.id in (v_operation.case_reference,v_operation.request_reference)
        or c.source_opportunity_id in (v_operation.case_reference,v_operation.request_reference))
      or exists(select from public.leads l where l.id in (v_operation.case_reference,v_operation.request_reference))
    then raise exception 'legacy_case' using errcode='PT409'; end if;
    update capital_private.partner_opportunities set legacy_checked_at=clock_timestamp() where id=p_opportunity;
  elsif p_action='entitlement' then
    if exists(select from capital_private.partner_economic_events
       where opportunity_id=p_opportunity and event in ('revenue_recognized','revenue_received','cancelled'))
       or exists(select from capital_private.partner_attribution_claims where opportunity_id=p_opportunity and decision is null)
    then raise insufficient_privilege; end if;
    insert into capital_private.partner_entitlements(opportunity_id,beneficiary_id,allocation_bps,evidence,assigned_by)
      values(p_opportunity,(p_data->>'beneficiary')::uuid,(p_data->>'allocation_bps')::integer,v_evidence,v_actor);
    if (select sum(allocation_bps) from capital_private.partner_entitlements where opportunity_id=p_opportunity)>10000
    then raise invalid_parameter_value; end if;
  elsif p_action='economic' then
    if v_type is null or v_at is null or v_amount is null or v_amount<>round(v_amount,2) or v_at>clock_timestamp()
      or v_at<v_operation.created_at or v_amount<0 then raise invalid_parameter_value; end if;
    select * into v_event from capital_private.partner_economic_events
      where event=v_type and evidence_key=(p_data->>'evidence_key')::uuid;
    if found then
      if (v_event.opportunity_id,v_event.amount,v_event.evidence,v_event.occurred_at)
        is distinct from (p_opportunity,v_amount,v_evidence,v_at)
      then raise exception 'event_conflict' using errcode='PT409'; end if;
      return v_event.id;
    end if;
    if v_type<>'revenue_reversed' and exists(select from capital_private.partner_economic_events
       where opportunity_id=p_opportunity and event='cancelled') then raise invalid_parameter_value; end if;
    v_required := case v_type when 'proposal' then 'analysis' when 'approved' then 'proposal'
      when 'contracted' then 'approved' when 'disbursed' then 'contracted'
      when 'revenue_recognized' then 'disbursed' when 'revenue_received' then 'revenue_recognized'
      when 'revenue_reversed' then 'revenue_received' end;
    if v_required is not null and not exists(select from capital_private.partner_economic_events
      where opportunity_id=p_opportunity and event=v_required and occurred_at<=v_at) then
      raise exception 'prerequisite_missing' using errcode='PT409';
    end if;
    if v_type in ('analysis','cancelled') and v_amount<>0 then raise invalid_parameter_value; end if;
    if v_type in ('proposal','approved','contracted','disbursed','revenue_recognized','revenue_received','revenue_reversed')
      and v_amount<=0 then raise invalid_parameter_value; end if;
    if v_type='revenue_reversed' and
      v_amount > (select sum(case event when 'revenue_received' then amount else -amount end)
      from capital_private.partner_economic_events where opportunity_id=p_opportunity
        and event in ('revenue_received','revenue_reversed')) then raise invalid_parameter_value; end if;
    insert into capital_private.partner_economic_events(opportunity_id,event,amount,evidence,evidence_key,actor,occurred_at)
      values(p_opportunity,v_type,v_amount,v_evidence,(p_data->>'evidence_key')::uuid,v_actor,v_at)
      returning id into v_return;
  else raise invalid_parameter_value;
  end if;
  insert into capital_private.partner_opportunity_history(opportunity_id,actor,action,detail)
    values(p_opportunity,v_actor,p_action,p_data);
  return coalesce(v_return,p_opportunity);
end $$;

revoke all on capital_private.partner_opportunities,capital_private.partner_referral_inbox,capital_private.partner_attribution_claims,
  capital_private.partner_beneficiaries,capital_private.partner_beneficiary_access,capital_private.partner_entitlements,
  capital_private.partner_economic_events,capital_private.partner_opportunity_history from public,anon,authenticated,service_role;
alter table capital_private.partner_opportunities enable row level security;
alter table capital_private.partner_referral_inbox enable row level security;
alter table capital_private.partner_attribution_claims enable row level security;
alter table capital_private.partner_beneficiaries enable row level security;
alter table capital_private.partner_beneficiary_access enable row level security;
alter table capital_private.partner_entitlements enable row level security;
alter table capital_private.partner_economic_events enable row level security;
alter table capital_private.partner_opportunity_history enable row level security;
revoke execute on function public.partner_receive_referral(text,uuid,uuid,uuid,jsonb),
  public.partner_operation_action(uuid,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.partner_receive_referral(text,uuid,uuid,uuid,jsonb) to service_role;
grant execute on function public.partner_operation_action(uuid,text,jsonb) to authenticated;
