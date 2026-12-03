create function public.partner_external_projection(p_environment text,p_org uuid,p_subject uuid,
    p_statement boolean default false,p_before timestamptz default null)
returns jsonb language plpgsql stable security definer set search_path = '' as $$
declare
  v_scope text := case when p_statement then 'statement' else 'read' end;
  v_partner uuid := capital_private.partner_external(p_environment,p_org,p_subject,v_scope);
begin
  if v_partner is null then return null; end if;
  if p_statement then
    return (select jsonb_build_object('version',1,'scope','statement','items',coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb))
      from (select c.id,c.state,c.calculated_amount::text as amount,c.created_at,c.recognized_at,
        o.product, 'BRL' as currency,
        (select coalesce(jsonb_agg(jsonb_build_object('state',e.state,'at',e.recorded_at,
            'amount',abs(e.amount)::text) order by e.id),'[]'::jsonb)
          from capital_private.partner_commission_entries e
          where e.commission_id=c.id and (e.action in ('recognize','payment','reverse','cancel'))) as statement
        from capital_private.partner_commissions c join capital_private.partner_beneficiaries b on b.id=c.beneficiary_id
        join capital_private.partner_beneficiary_access a on a.beneficiary_id=b.id
        join capital_private.partner_opportunities o on o.id=c.opportunity_id
        where b.partner_id=v_partner and a.subject=p_subject and a.active
          and (p_before is null or c.created_at<p_before)
        order by c.created_at desc,c.id limit 25) s);
  end if;
  return (select jsonb_build_object('version',1,'scope','opportunities','items',coalesce(jsonb_agg(to_jsonb(s)),'[]'::jsonb))
    from (select o.id,o.product,o.created_at,o.origin,
      coalesce((select e.event from capital_private.partner_economic_events e where e.opportunity_id=o.id
        order by e.occurred_at desc,e.recorded_at desc limit 1),'requested') as state
      from capital_private.partner_opportunities o
      where o.origin_partner=v_partner and o.origin_subject=p_subject
        and (p_before is null or o.created_at<p_before)
      order by o.created_at desc,o.id limit 25) s);
end $$;

create function public.partner_operations_read(p_search text default null,p_offset integer default 0,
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
      coalesce((select e.event from capital_private.partner_economic_events e where e.opportunity_id=o.id
        order by e.occurred_at desc,e.recorded_at desc limit 1),'requested') as state,
      (select count(*) from capital_private.partner_attribution_claims where opportunity_id=o.id and decision is null) as conflicts
    from capital_private.partner_opportunities o join capital_private.commercial_partners p on p.id=o.origin_partner
    where (p_opportunity is null or p_opportunity=o.id) and
      (nullif(p_search,'') is null or o.id::text=p_search or o.case_reference::text=p_search
        or strpos(lower(p.display_name),lower(left(p_search,160)))>0)
  ), page as (
    select * from scope order by conflicts desc,created_at desc,id limit 25 offset greatest(0,p_offset)
  )
  select jsonb_build_object('total',(select count(*) from scope),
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

create function public.partner_dashboard(p_from timestamptz,p_to timestamptz,p_org uuid default null,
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
    select s.lead_id,l.acquired_at,f.stage,f.approved_at,p.id as partner_id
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

revoke execute on function public.partner_external_projection(text,uuid,uuid,boolean,timestamptz),
  public.partner_operations_read(text,integer,uuid),public.partner_dashboard(timestamptz,timestamptz,uuid,uuid,uuid,text,text,text)
  from public,anon,authenticated,service_role;
grant execute on function public.partner_external_projection(text,uuid,uuid,boolean,timestamptz) to service_role;
grant execute on function public.partner_operations_read(text,integer,uuid),
  public.partner_dashboard(timestamptz,timestamptz,uuid,uuid,uuid,text,text,text) to authenticated;

create function public.partner_external_can_refer(p_environment text,p_org uuid,p_subject uuid)
returns boolean language sql stable security definer set search_path = '' as $$
  select capital_private.partner_external(p_environment,p_org,p_subject,'refer') is not null
$$;

revoke execute on function public.partner_external_can_refer(text,uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.partner_external_can_refer(text,uuid,uuid) to service_role;
