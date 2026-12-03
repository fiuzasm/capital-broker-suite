-- Read only. The controls remain in the integration tables and environment configuration.
create or replace function public.commercial_launch_status()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if coalesce(auth.jwt()->>'aal','') <> 'aal2' or not public.is_operational_user()
    or not public.has_role(auth.uid(),'admin'::public.app_role)
  then raise insufficient_privilege; end if;
  return jsonb_build_object(
    'features', (select jsonb_object_agg(feature,enabled) from capital_private.partner_features)
      || coalesce((select to_jsonb(s)-'singleton' from capital_private.commercial_settings s),'{}'::jsonb),
    'operators', coalesce((
      select jsonb_agg(jsonb_build_object('id',u.user_id,
        'commercial',capital_private.partner_is_operator(u.user_id),
        'financial',f.user_id is not null) order by u.user_id)
      from (select user_id from capital_private.commercial_operators union select user_id from capital_private.partner_financial_operators) u
      left join capital_private.partner_financial_operators f using (user_id)
    ),'[]'::jsonb),
    'partners', coalesce((
      select jsonb_agg(to_jsonb(p) order by p.organization,p.environment) from (
        select cp.organization,cp.environment,f.stage,
          array(select pp.product from capital_private.partner_products pp where pp.partner_id=cp.id order by pp.product) as products,
          (select count(*) from capital_private.partner_access a where a.partner_id=cp.id and a.can_refer) as referral_grants,
          (select count(*) from capital_private.partner_access a where a.partner_id=cp.id and a.can_read) as projection_grants,
          (select count(*) from capital_private.partner_access a where a.partner_id=cp.id and a.can_statement) as statement_grants
        from capital_private.commercial_partners cp join capital_private.partner_funnel f on f.lead_id=cp.lead_id
      ) p
    ),'[]'::jsonb),
    'credit_parameters', coalesce((
      select jsonb_agg(jsonb_build_object('product',product,'version',version,'status',status,'valid_from',valid_from,
        'valid_until',valid_until,'institution',institution_id) order by product,version)
      from public.credit_product_parameters
    ),'[]'::jsonb),
    'financial_rules', coalesce((
      select jsonb_agg(jsonb_build_object('product',product,'organization',organization,'version',version,'valid_from',valid_from,
        'valid_until',valid_until,'status',case when revoked_at is not null then 'revoked'
          when approved_at is null then 'draft' else 'approved' end) order by product,version)
      from capital_private.partner_commission_rules
    ),'[]'::jsonb),
    'financial_templates', (select count(*) from capital_private.partner_rule_templates),
    'pending_attribution', (select count(*) from capital_private.partner_attribution_claims where decision is null),
    'pending_payments', (select count(*) from capital_private.partner_commissions where state='payment_review')
  );
end;
$$;

revoke all on function public.commercial_launch_status() from public,anon,authenticated,service_role;
grant execute on function public.commercial_launch_status() to authenticated;

create or replace function public.partner_dashboard(p_from timestamptz,p_to timestamptz,p_org uuid default null,
    p_partner uuid default null,p_responsible uuid default null,p_product text default null,
    p_origin text default null,p_stage text default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := capital_private.partner_actor(false);
  v_finance boolean := capital_private.partner_enabled('commissions') and exists(
    select from capital_private.partner_financial_operators where user_id=v_actor);
begin
  if p_from is null or p_to is null or p_from>=p_to or p_to-p_from>interval '370 days'
  then raise invalid_parameter_value; end if;
  return (with scope as (
    select s.lead_id,l.acquired_at,f.stage,f.approved_at,f.next_at,p.id as partner_id
    from capital_private.commercial_lead_sources s join capital_private.commercial_leads l on l.id=s.lead_id
    left join capital_private.partner_funnel f on f.lead_id=l.id
    left join capital_private.commercial_partners p on p.lead_id=l.id
    where (p_org is null or s.organization_id=p_org) and (p_partner is null or p.id=p_partner)
      and (p_responsible is null or f.responsible=p_responsible)
      and (p_stage is null or coalesce(f.stage,'potential')=p_stage)
      and (p_product is null or exists(select from capital_private.partner_products pp
        where pp.partner_id=p.id and pp.product=p_product))
  ), opportunities as (
    select o.* from capital_private.partner_opportunities o join scope s on s.partner_id=o.origin_partner
    where (p_product is null or o.product=p_product) and (p_origin is null or o.origin=p_origin)
  ), period_opportunities as (
    select * from opportunities where created_at>=p_from and created_at<p_to
  ), cycle as (
    select e.opportunity_id,e.event,e.amount,e.occurred_at from capital_private.partner_economic_events e
    join opportunities o on o.id=e.opportunity_id where e.occurred_at>=p_from and e.occurred_at<p_to
  ), receipts as (
    select c.opportunity_id,c.state,c.snapshot,c.calculated_amount,c.id,c.recognized_at,c.created_at
    from capital_private.partner_commissions c join opportunities o on o.id=c.opportunity_id
  ), entries as (
    select e.action,e.amount,e.commission_id from capital_private.partner_commission_entries e
    join receipts r on r.id=e.commission_id where e.recorded_at>=p_from and e.recorded_at<p_to
  ), cohort as (
    select * from scope where acquired_at>=p_from and acquired_at<p_to
  ), financial_cases as (
    select distinct on (opportunity_id) opportunity_id,snapshot from receipts
    where recognized_at>=p_from and recognized_at<p_to order by opportunity_id,recognized_at,id
  )
  select jsonb_build_object(
    'eligible',(select count(*) from cohort),
    'potential',(select count(*) from cohort where stage is null or stage='potential'),
    'contact_attempts',(select count(*) from capital_private.partner_history h join scope s using(lead_id)
      where action='attempt' and occurred_at>=p_from and occurred_at<p_to),
    'average_first_attempt_days',(select round(avg(extract(epoch from first_attempt.at-c.acquired_at)/86400),2)
      from cohort c join lateral (select min(occurred_at) as at from capital_private.partner_history h
        where h.lead_id=c.lead_id and h.action='attempt' and h.occurred_at>=c.acquired_at and h.occurred_at<p_to
      ) first_attempt on first_attempt.at is not null),
    'overdue_followups',(select count(*) from scope where next_at<=statement_timestamp()
      and stage not in ('ended','lost','suspended')),
    'meetings_scheduled',(select count(*) from capital_private.partner_history h join scope s using(lead_id)
      where action='meeting_scheduled' and occurred_at>=p_from and occurred_at<p_to),
    'meetings_held',(select count(*) from capital_private.partner_history h join scope s using(lead_id)
      where action='meeting_held' and occurred_at>=p_from and occurred_at<p_to),
    'approved',(select count(*) from cohort where approved_at<p_to),
    'average_conversion_days',(select round(avg(extract(epoch from approved_at-acquired_at)/86400),2)
      from cohort where approved_at<p_to),
    'active_partners',(select count(*) from scope where stage='active'),
    'referring_partners',(select count(distinct origin_partner) from period_opportunities),
    'active_without_referrals',(select count(*) from scope s where s.stage='active'
      and not exists(select from period_opportunities o where o.origin_partner=s.partner_id)),
    'partners_with_open_cases',(select count(distinct o.origin_partner) from opportunities o
      where not exists(select from capital_private.partner_economic_events e where e.opportunity_id=o.id
        and e.event in ('revenue_received','cancelled'))),
    'partners_with_disbursement',(select count(distinct o.origin_partner) from cycle c join opportunities o
      on o.id=c.opportunity_id where c.event='disbursed'),
    'referral_count',(select count(*) from period_opportunities),
    'requested_credit',(select coalesce(sum(requested_amount),0)::text from period_opportunities),
    'approved_credit',(select coalesce(sum(amount),0)::text from cycle where event='approved'),
    'contracted_credit',(select coalesce(sum(amount),0)::text from cycle where event='contracted'),
    'disbursed_credit',(select coalesce(sum(amount),0)::text from cycle where event='disbursed'),
    'finance',case when v_finance then jsonb_build_object(
      'revenue_recognized',(select coalesce(sum(amount),0)::text from cycle where event='revenue_recognized'),
      'revenue_received',(select coalesce(sum(amount),0)::text from cycle where event='revenue_received'),
      'revenue_reversed',(select coalesce(sum(amount),0)::text from cycle where event='revenue_reversed'),
      'gross_calculated',(select coalesce(sum((snapshot->>'gross')::numeric),0)::text from financial_cases),
      'deductions_calculated',(select coalesce(sum((snapshot->>'deduction')::numeric),0)::text from financial_cases),
      'net_calculated',(select coalesce(sum((snapshot->>'net')::numeric),0)::text from financial_cases),
      'retained_calculated',(select coalesce(sum((snapshot->>'retained')::numeric),0)::text from financial_cases),
      'estimated',(select coalesce(sum(calculated_amount),0)::text from receipts
        where state='estimated' and created_at>=p_from and created_at<p_to),
      'recognized',(select coalesce(sum(amount),0)::text from entries where action='recognize'),
      'paid',(select coalesce(sum(-amount),0)::text from entries where action='payment'),
      'adjustments',(select coalesce(sum(-amount),0)::text from entries where action in ('cancel','reverse'))) end));
end $$;

create or replace function public.partner_funnel_read(p_search text default null,p_stage text default null,
    p_responsible uuid default null,p_offset integer default 0,p_lead uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
begin
  perform capital_private.partner_actor(false);
  return (with queue as (
    select l.id,l.acquired_at,l.subscriber_kind,l.possible_match,
      case when not (s.suppressed or coalesce(f.local_suppression,false)) then l.organization_name end as organization_name,
      case when 'email'=any(contact.channels) then l.email end as email,
      case when contact.channels && array['phone','whatsapp'] then l.phone end as phone,
      s.organization_id,s.environment,contact.channels,
      case when s.suppressed then '{}'::text[] else s.channels end as source_channels,
      s.suppressed or coalesce(f.local_suppression,false) as suppressed,
      coalesce(f.stage,'potential') as stage,coalesce(f.revision,1) as revision,f.responsible,
      f.next_action,f.next_at,f.last_activity,p.id as partner_id, activity.last_referral, activity.recent_referrals,
      exists(select from capital_private.partner_history h where h.lead_id=l.id and h.action='attempt') as approached,
      meetings.last_scheduled>coalesce(meetings.last_held,'-infinity'::timestamptz) as meeting_pending,
      meetings.last_held is not null as meeting_held,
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
    cross join lateral (
      select case when s.suppressed or coalesce(f.local_suppression,false) then '{}'::text[]
        else array(select channel from unnest(s.channels) channel
          where f.preferred_channels is null or channel=any(f.preferred_channels)) end as channels
    ) contact
    left join lateral (
      select max(occurred_at) filter (where action='meeting_scheduled') as last_scheduled,
        max(occurred_at) filter (where action='meeting_held') as last_held
      from capital_private.partner_history where lead_id=l.id
        and action in ('meeting_scheduled','meeting_held')
    ) meetings on true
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
    select * from queue where (p_stage is null or stage=p_stage
      or (p_stage='unapproached' and stage='potential' and not approached and not suppressed)
      or (p_stage='due' and 'return_due'=any(reasons) and stage not in ('ended','lost','suspended'))
      or (p_stage='meeting_pending' and meeting_pending and stage not in ('ended','lost','suspended'))
      or (p_stage='meeting_held' and meeting_held)
      or (p_stage='without_referrals' and stage='active' and last_referral is null))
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

create or replace function public.partner_operations_read(p_queue text,p_search text default null,p_offset integer default 0,
    p_opportunity uuid default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_actor uuid := capital_private.partner_actor(false);
  v_finance boolean := capital_private.partner_enabled('commissions') and exists(
    select from capital_private.partner_financial_operators where user_id=v_actor);
begin
  if not capital_private.partner_enabled('opportunities') then raise insufficient_privilege; end if;
  return (with scope as (
    select o.id,o.organization,o.case_reference,o.origin_partner,o.origin_subject,o.site_reference,
      o.property_reference,o.campaign_reference,o.simulation_reference,o.request_reference,o.product,o.origin,
      o.assigned_to,o.requested_amount::text,o.created_at,p.display_name,
      coalesce((select max(e.recorded_at) from capital_private.partner_economic_events e
        where e.opportunity_id=o.id),o.created_at) as last_activity,
      coalesce((select e.event from capital_private.partner_economic_events e where e.opportunity_id=o.id
        order by e.occurred_at desc,e.recorded_at desc limit 1),'requested') as state,
      (select count(*) from capital_private.partner_attribution_claims where opportunity_id=o.id and decision is null) as conflicts
    from capital_private.partner_opportunities o join capital_private.commercial_partners p on p.id=o.origin_partner
    where (p_opportunity is null or p_opportunity=o.id) and
      (nullif(p_search,'') is null or o.id::text=p_search or o.case_reference::text=p_search
        or strpos(lower(p.display_name),lower(left(p_search,160)))>0)
  ), filtered as (
    select * from scope where case p_queue
      when 'open' then state not in ('cancelled','revenue_received','revenue_reversed')
      when 'stalled' then state not in ('cancelled','revenue_received','revenue_reversed')
        and last_activity < statement_timestamp()-interval '14 days'
      when 'conflicts' then conflicts>0
      else true end
  ), page as (
    select * from filtered order by conflicts desc,created_at desc,id limit 25 offset greatest(0,p_offset)
  )
  select jsonb_build_object('total',(select count(*) from filtered),
    'items',coalesce((select jsonb_agg(to_jsonb(page)) from page),'[]'::jsonb),
    'claims',coalesce((select jsonb_agg(jsonb_build_object('id',c.id,'claimant',p.display_name,
        'decision',c.decision,'evidence',c.evidence,'decided_at',c.decided_at,'created_at',c.created_at) order by c.created_at)
      from capital_private.partner_attribution_claims c join capital_private.commercial_partners p on p.id=c.claimant
      where c.opportunity_id=p_opportunity),'[]'::jsonb),
    'event_history',coalesce((select jsonb_agg(jsonb_build_object('id',e.id,'event',e.event,
        'amount',case when v_finance or e.event not in ('revenue_recognized','revenue_received','revenue_reversed')
          then e.amount::text end,'evidence',case when v_finance then e.evidence end,
        'evidence_key',case when v_finance then e.evidence_key end,
        'occurred_at',e.occurred_at,'actor',e.actor) order by e.occurred_at,e.id)
      from capital_private.partner_economic_events e where e.opportunity_id=p_opportunity),'[]'::jsonb),
    'finance',case when v_finance then jsonb_build_object(
      'rules',coalesce((select jsonb_agg(to_jsonb(r)) from (
        select id,agreement_reference,version,valid_from,valid_until,product,basis,created_at,approved_at,revoked_at
        from capital_private.partner_commission_rules order by created_at desc limit 100) r),'[]'::jsonb),
      'templates',coalesce((select jsonb_agg(to_jsonb(t)) from capital_private.partner_rule_templates t),'[]'::jsonb),
      'beneficiaries',coalesce((select jsonb_agg(to_jsonb(b)) from (
        select id,partner_id,name,agreement_reference from capital_private.partner_beneficiaries order by created_at desc limit 100) b),'[]'::jsonb),
      'entitlements',coalesce((select jsonb_agg(to_jsonb(e)) from capital_private.partner_entitlements e
        where e.opportunity_id=p_opportunity),'[]'::jsonb),
      'commissions',coalesce((select jsonb_agg(to_jsonb(c) || jsonb_build_object('entries',
        (select jsonb_agg(to_jsonb(e) order by e.id) from capital_private.partner_commission_entries e where e.commission_id=c.id)))
        from capital_private.partner_commissions c where c.opportunity_id=p_opportunity),'[]'::jsonb),
      'closings',coalesce((select jsonb_agg(to_jsonb(q)) from (select period,closed_at from capital_private.partner_period_closings
        order by period desc limit 36) q),'[]'::jsonb)) end));
end $$;
revoke all on function public.partner_operations_read(text,text,integer,uuid) from public,anon,authenticated,service_role;
grant execute on function public.partner_operations_read(text,text,integer,uuid) to authenticated;

create or replace function public.partner_operations_read(p_search text default null,p_offset integer default 0,
    p_opportunity uuid default null)
returns jsonb language sql stable set search_path = '' as $$
  select public.partner_operations_read(null::text,p_search,p_offset,p_opportunity)
$$;
