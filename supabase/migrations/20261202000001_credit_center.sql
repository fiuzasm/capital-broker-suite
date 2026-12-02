-- The operator endpoint checks AAL2 before invoking this service-only worklist.
create function public.credit_finance_queue_page(
  p_actor uuid, p_search text, p_status text, p_origin text, p_product text,
  p_organization text, p_broker uuid, p_page integer
) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare v_page integer := least(greatest(coalesce(p_page,1),1),10000);
begin
  if not public.credit_finance_operator(p_actor) then raise insufficient_privilege; end if;
  return (
    with matched as (
      select id,status,assigned_to,revision,created_at,updated_at,payload
      from public.credit_opportunities o
      where (p_status is null or status=p_status)
        and (p_origin is null or payload->>'origin'=p_origin)
        and (p_product is null or o.product=p_product)
        and (nullif(btrim(p_organization),'') is null or
          strpos(lower(payload->>'organization'),lower(left(btrim(p_organization),160))) > 0)
        and (p_broker is null or payload->>'broker_id'=p_broker::text)
        and (nullif(btrim(p_search),'') is null or strpos(lower(concat_ws(' ',payload#>>'{interested,name}',
          payload#>>'{interested,email}',payload->>'organization',id::text,source_opportunity_id::text)),
          lower(left(btrim(p_search),160))) > 0)
      order by created_at desc,id
      limit 26 offset (v_page-1)*25
    ),
    page_rows as (select * from matched order by created_at desc,id limit 25)
    select jsonb_build_object('rows',coalesce((select jsonb_agg(to_jsonb(r) order by r.created_at desc,r.id)
      from page_rows r),'[]'), 'page',v_page,'has_more',(select count(*)>25 from matched))
  );
end $$;

-- Event history shares the existing portal scope and returns commercial statuses and dates only.
create function public.credit_finance_portal_history(p_issuer text,p_org uuid,p_broker uuid,p_manage boolean)
returns jsonb language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('receipt',o.receipt,'history',coalesce((
      select jsonb_agg(to_jsonb(h) order by h.revision desc)
      from (
        select e.revision, e.projection->>'status' as status, e.projection->>'updated_at' as updated_at
        from public.credit_opportunity_events e
        where e.opportunity_id=(o.receipt->>'id')::uuid and e.event_type in ('credit.opportunity.received.v1',
          'credit.opportunity.status_changed.v1','credit.opportunity.formalization_requested.v1')
        order by e.revision desc limit 12
      ) h
    ),'[]')) order by o.position),'[]')
  from jsonb_array_elements(public.credit_finance_portal(p_issuer,p_org,p_broker,p_manage))
    with ordinality as o(receipt,position);
$$;

revoke all on function public.credit_finance_queue_page(uuid,text,text,text,text,text,uuid,integer),
  public.credit_finance_portal_history(text,uuid,uuid,boolean) from public,anon,authenticated,service_role;
grant execute on function public.credit_finance_queue_page(uuid,text,text,text,text,text,uuid,integer),
  public.credit_finance_portal_history(text,uuid,uuid,boolean) to service_role;
