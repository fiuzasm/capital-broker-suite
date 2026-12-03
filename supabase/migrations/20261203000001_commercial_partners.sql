-- Subscriber capture remains the source of the funnel. Partner and beneficiary identities require separate approval.
create table capital_private.partner_features (
  feature text primary key check (feature in ('funnel','opportunities','projections','commissions','statements')),
  enabled boolean not null default false
);
insert into capital_private.partner_features(feature)
values ('funnel'),('opportunities'),('projections'),('commissions'),('statements');

create table capital_private.partner_financial_operators (
  user_id uuid primary key references auth.users
);
create table capital_private.partner_funnel (
  lead_id uuid primary key references capital_private.commercial_leads,
  stage text not null default 'potential' check (stage in ('potential','contacted','interested','qualifying',
    'documents_pending','review','active','suspended','ended','lost')),
  responsible uuid references auth.users,
  next_action text check (char_length(next_action)<=240),
  next_at timestamptz,
  last_activity timestamptz,
  local_suppression boolean not null default false,
  preferred_channels text[],
  relationship_interest boolean not null default false,
  qualified_at timestamptz,
  approved_at timestamptz,
  revision integer not null default 1
);
create table capital_private.partner_history (
  id bigint generated always as identity primary key,
  lead_id uuid not null references capital_private.commercial_leads,
  actor uuid not null references auth.users,
  action text not null,
  previous_stage text not null,
  stage text not null,
  note text not null check (char_length(note) between 1 and 1000),
  scheduled_for timestamptz,
  occurred_at timestamptz not null default clock_timestamp()
);
create index partner_history_lead on capital_private.partner_history(lead_id,id desc);
create table capital_private.commercial_partners (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null unique references capital_private.partner_funnel,
  issuer text not null,
  organization uuid not null,
  environment text not null,
  display_name text not null check (char_length(display_name) between 2 and 160),
  partner_type text not null check (partner_type in ('agency','broker','other')),
  legal_type text not null check (legal_type in ('individual','company')),
  approved_by uuid not null references auth.users,
  approved_at timestamptz not null default clock_timestamp(),
  approval_reference text not null check (char_length(approval_reference) between 8 and 240),
  unique(issuer,organization,environment),
  unique(id,organization)
);
create table capital_private.partner_credit_products (
  code text primary key,
  label text not null
);
insert into capital_private.partner_credit_products values
  ('home_equity','Home Equity'),('real_estate_purchase_financing','Financiamento imobiliário');
create table capital_private.partner_products (
  partner_id uuid references capital_private.commercial_partners,
  product text references capital_private.partner_credit_products,
  primary key(partner_id,product)
);
create table capital_private.partner_access (
  partner_id uuid references capital_private.commercial_partners,
  subject uuid,
  can_refer boolean not null,
  can_read boolean not null,
  can_statement boolean not null,
  primary key(partner_id,subject)
);

create function capital_private.partner_enabled(p_feature text) returns boolean
language sql stable set search_path = '' as $$
  select coalesce((select enabled from capital_private.partner_features where feature=p_feature),false)
$$;

create function capital_private.partner_is_operator(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select from capital_private.commercial_operators o join public.profiles p on p.id=o.user_id
    join public.user_roles r on r.user_id=o.user_id
    where o.user_id=p_user and p.approval_status='approved' and r.role in ('admin','gerente'))
$$;

create function capital_private.partner_actor(p_sensitive boolean,p_financial boolean default false) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not capital_private.partner_enabled('funnel') or not public.can_operate_commercial_leads()
     or (p_sensitive and coalesce(auth.jwt()->>'aal','') <> 'aal2')
     or (p_financial and not exists(select from capital_private.partner_financial_operators where user_id=auth.uid()))
  then raise insufficient_privilege; end if;
  return auth.uid();
end $$;

create function public.partner_funnel_action(p_lead uuid,p_revision integer,p_action text,p_data jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare
  v_actor uuid := capital_private.partner_actor(p_action in ('stage','approve','access','suppress','assign'));
  v_source capital_private.commercial_lead_sources;
  v_funnel capital_private.partner_funnel;
  v_before text;
  v_target text := p_data->>'stage';
  v_note text := btrim(p_data->>'note');
  v_due timestamptz := (p_data->>'due')::timestamptz;
  v_responsible uuid := (p_data->>'responsible')::uuid;
  v_partner uuid;
begin
  if p_action is null or p_action not in ('stage','approve','access','suppress','assign','attempt',
      'meeting_scheduled','meeting_held','objection','note','next_action','document','preference')
      or v_note is null or char_length(v_note) not between 1 and 1000 then
    raise invalid_parameter_value; end if;
  select * into strict v_source from capital_private.commercial_lead_sources where lead_id=p_lead for update;
  insert into capital_private.partner_funnel(lead_id,responsible)
  select id,assigned_to from capital_private.commercial_leads where id=p_lead on conflict do nothing;
  select * into strict v_funnel from capital_private.partner_funnel where lead_id=p_lead for update;
  if v_funnel.revision<>p_revision then raise exception 'stale_revision' using errcode='PT409'; end if;
  v_before := v_funnel.stage;
  if p_action='stage' then
    if v_target is null or not (
      (v_before='potential' and v_target in ('contacted','lost','ended'))
      or (v_before='contacted' and v_target in ('interested','lost','ended'))
      or (v_before='interested' and v_target in ('qualifying','lost','ended'))
      or (v_before='qualifying' and v_target in ('documents_pending','review','lost','ended'))
      or (v_before='documents_pending' and v_target in ('qualifying','review','lost','ended'))
      or (v_before='review' and v_target in ('documents_pending','lost','ended'))
      or (v_before='active' and v_target in ('suspended','ended'))
      or (v_before='suspended' and v_target in ('active','ended'))
      or (v_before='lost' and v_target='potential')
    ) then raise invalid_parameter_value; end if;
    v_funnel.stage := v_target;
    if v_target='interested' then v_funnel.relationship_interest := true; end if;
    if v_target='review' then v_funnel.qualified_at := clock_timestamp(); end if;
  elsif p_action='approve' then
    if v_before<>'review' or char_length(v_note)>240 or v_funnel.responsible is null
       or v_funnel.responsible=v_actor then raise insufficient_privilege; end if;
    insert into capital_private.commercial_partners(lead_id,issuer,organization,environment,display_name,
      partner_type,legal_type,approved_by,approval_reference)
    values(p_lead,v_source.issuer,v_source.organization_id,v_source.environment,p_data->>'display_name',
      p_data->>'partner_type',p_data->>'legal_type',v_actor,v_note) returning id into v_partner;
    insert into capital_private.partner_products(partner_id,product)
      select v_partner,value from jsonb_array_elements_text(p_data->'products');
    if not found then raise invalid_parameter_value; end if;
    v_funnel.stage := 'active';
    v_funnel.approved_at := clock_timestamp();
  elsif p_action='access' then
    select id into strict v_partner from capital_private.commercial_partners where lead_id=p_lead;
    if v_before not in ('active','suspended') then raise insufficient_privilege; end if;
    insert into capital_private.partner_access values(v_partner,(p_data->>'subject')::uuid,
      coalesce((p_data->>'refer')::boolean,false),coalesce((p_data->>'read')::boolean,false),
      coalesce((p_data->>'statement')::boolean,false))
    on conflict(partner_id,subject) do update set can_refer=excluded.can_refer,
      can_read=excluded.can_read,can_statement=excluded.can_statement;
    v_note := left(format('%s | %s',p_data-'note',v_note),1000);
  elsif p_action='suppress' then
    v_funnel.local_suppression := (p_data->>'suppressed')::boolean;
  elsif p_action='assign' then
    if not capital_private.partner_is_operator(v_responsible) then raise invalid_parameter_value; end if;
    v_funnel.responsible := v_responsible;
  elsif p_action='attempt' then
    if v_source.suppressed or v_funnel.local_suppression or
      (p_data->>'channel') is null or not ((p_data->>'channel')=any(v_source.channels))
      or (v_funnel.preferred_channels is not null and not ((p_data->>'channel')=any(v_funnel.preferred_channels)))
    then raise insufficient_privilege; end if;
    v_note := left((p_data->>'channel') || ' | ' || v_note,1000);
  elsif p_action in ('next_action','meeting_scheduled') then
    if v_due is null then raise invalid_parameter_value; end if;
    v_funnel.next_action := left(v_note,240);
    v_funnel.next_at := v_due;
  elsif p_action='preference' then
    v_funnel.preferred_channels := array(select jsonb_array_elements_text(p_data->'channels'));
    if not v_funnel.preferred_channels <@ v_source.channels then raise invalid_parameter_value; end if;
    v_note := left(format('%s | %s',v_funnel.preferred_channels,v_note),1000);
  elsif p_action='meeting_held' then
    v_funnel.next_action := null;
    v_funnel.next_at := null;
  end if;
  update capital_private.partner_funnel set stage=v_funnel.stage,responsible=v_funnel.responsible,
    next_action=v_funnel.next_action,next_at=v_funnel.next_at,last_activity=clock_timestamp(),
    local_suppression=v_funnel.local_suppression,preferred_channels=v_funnel.preferred_channels,
    relationship_interest=v_funnel.relationship_interest,
    qualified_at=v_funnel.qualified_at,approved_at=v_funnel.approved_at,revision=revision+1 where lead_id=p_lead;
  insert into capital_private.partner_history(lead_id,actor,action,previous_stage,stage,note,scheduled_for)
    values(p_lead,v_actor,p_action,v_before,v_funnel.stage,v_note,v_due);
  return coalesce(v_partner,p_lead);
end $$;

create function public.partner_capabilities() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when capital_private.partner_enabled('funnel') and public.can_operate_commercial_leads()
    then jsonb_build_object('funnel',true,'opportunities',capital_private.partner_enabled('opportunities'),
      'finance',capital_private.partner_enabled('commissions') and exists(
        select from capital_private.partner_financial_operators where user_id=auth.uid()),
      'mfa',coalesce(auth.jwt()->>'aal','')='aal2') else '{}'::jsonb end
$$;

create function public.partner_funnel_read(p_search text default null,p_stage text default null,
    p_responsible uuid default null,p_offset integer default 0,p_lead uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform capital_private.partner_actor(false);
  return (with queue as (
    select l.id,l.acquired_at,l.subscriber_kind,l.possible_match,
      case when not (s.suppressed or coalesce(f.local_suppression,false)) then l.organization_name end as organization_name,
      case when not coalesce(f.local_suppression,false) and 'email'=any(s.channels) then l.email end as email,
      case when not coalesce(f.local_suppression,false) and s.channels && array['phone','whatsapp'] then l.phone end as phone,
      s.organization_id,s.environment,case when coalesce(f.local_suppression,false) then '{}'::text[] else s.channels end as channels,
      s.suppressed or coalesce(f.local_suppression,false) as suppressed,
      coalesce(f.stage,'potential') as stage,coalesce(f.revision,1) as revision,f.responsible,
      f.next_action,f.next_at,f.last_activity,p.id as partner_id, activity.last_referral, activity.recent_referrals,
      array_remove(array[
        case when f.next_at<=now() then 'return_due' end,
        case when coalesce(f.last_activity,l.acquired_at)<now()-interval '14 days' then 'inactive_followup' end,
        case when f.relationship_interest then 'interest' end,
        case when f.stage='review' then 'review' end,
        case when activity.recent_referrals>0 then 'recent_referral' end,
        case when activity.open_cases>0 then 'open_cases' end,
        case when activity.disbursed_cases>0 then 'converted_case' end],null) as reasons
    from capital_private.commercial_leads l join capital_private.commercial_lead_sources s on s.lead_id=l.id
    left join capital_private.partner_funnel f on f.lead_id=l.id
    left join capital_private.commercial_partners p on p.lead_id=l.id
    left join lateral (
      select max(o.created_at) as last_referral,
        count(*) filter (where o.created_at>=now()-interval '30 days') as recent_referrals,
        count(*) filter (where not exists(select from capital_private.partner_economic_events e
          where e.opportunity_id=o.id and e.event in ('revenue_received','cancelled'))) as open_cases,
        count(*) filter (where exists(select from capital_private.partner_economic_events e
          where e.opportunity_id=o.id and e.event='disbursed')) as disbursed_cases
      from capital_private.partner_opportunities o where o.origin_partner=p.id
    ) activity on p.id is not null
    where (p_lead is null or l.id=p_lead)
  ), matched as (
    select * from queue where (p_stage is null or stage=p_stage)
    and (p_responsible is null or responsible=p_responsible)
    and (nullif(p_search,'') is null or id::text=p_search or
      strpos(lower(coalesce(organization_name,'')),lower(left(p_search,160)))>0)
  ), page as (
    select * from matched order by not suppressed desc,
      'return_due'=any(reasons) desc,cardinality(reasons) desc,acquired_at desc,id limit 25 offset greatest(0,p_offset)
  )
  select jsonb_build_object('total',(select count(*) from matched),
    'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
    'operators',coalesce((select jsonb_agg(jsonb_build_object('id',o.user_id,'name',p.full_name) order by p.full_name)
      from capital_private.commercial_operators o join public.profiles p on p.id=o.user_id
      where capital_private.partner_is_operator(o.user_id)),'[]'::jsonb),
    'history',coalesce((select jsonb_agg(to_jsonb(h) order by h.id desc) from
      (select id,actor,action,previous_stage,stage,note,scheduled_for,occurred_at
      from capital_private.partner_history where lead_id=p_lead order by id desc limit 100) h),'[]'::jsonb)));
end $$;

revoke all on capital_private.partner_features,capital_private.partner_financial_operators,
  capital_private.partner_funnel,capital_private.partner_history,capital_private.commercial_partners,
  capital_private.partner_credit_products,capital_private.partner_products,capital_private.partner_access from public,anon,authenticated,service_role;
alter table capital_private.partner_features enable row level security;
alter table capital_private.partner_financial_operators enable row level security;
alter table capital_private.partner_funnel enable row level security;
alter table capital_private.partner_history enable row level security;
alter table capital_private.commercial_partners enable row level security;
alter table capital_private.partner_credit_products enable row level security;
alter table capital_private.partner_products enable row level security;
alter table capital_private.partner_access enable row level security;
revoke execute on function public.partner_funnel_action(uuid,integer,text,jsonb),
  public.partner_funnel_read(text,text,uuid,integer,uuid),public.partner_capabilities() from public,anon,service_role;
grant execute on function public.partner_funnel_action(uuid,integer,text,jsonb),
  public.partner_funnel_read(text,text,uuid,integer,uuid),public.partner_capabilities() to authenticated;
