create table public.credit_products (
  code text primary key,
  label text not null
);
insert into public.credit_products values ('real_estate_purchase_financing', 'Financiamento para aquisição de imóvel');

create table public.credit_product_parameters (
  id uuid primary key default gen_random_uuid(),
  product text not null references public.credit_products,
  institution_id uuid references public.banks,
  version integer not null check (version > 0),
  status text not null default 'draft' check (status in ('draft','validated','published','revoked')),
  valid_from timestamptz not null,
  valid_until timestamptz not null check (valid_until > valid_from),
  engine text not null check (engine = 'purchase-fixed-v1'),
  source text not null check (length(source) between 1 and 160),
  terms jsonb not null check (jsonb_typeof(terms) = 'object'),
  created_by uuid not null references auth.users,
  validated_by uuid references auth.users,
  published_by uuid references auth.users,
  published_at timestamptz,
  revoked_by uuid references auth.users,
  revoked_at timestamptz,
  approval_reference text,
  unique (product, version),
  exclude using gist (tstzrange(valid_from, valid_until, '[)') with &&) where (status = 'published')
);

create table public.credit_opportunities (
  id uuid primary key default gen_random_uuid(),
  issuer text not null,
  source_opportunity_id uuid not null,
  organization_id uuid not null,
  product text not null references public.credit_products,
  payload jsonb,
  status text not null default 'received' check (status in ('received','in_service','qualifying','qualified',
    'not_interested','closed','formalization_pending','withdrawn')),
  assigned_to uuid references auth.users,
  revision integer not null default 1 check (revision > 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (issuer, source_opportunity_id),
  check ((status = 'withdrawn') = (payload is null))
);
create index credit_opportunities_org_idx on public.credit_opportunities (issuer, organization_id, created_at desc);
create index credit_opportunities_queue_idx on public.credit_opportunities (status, created_at desc);

create table public.credit_opportunity_inbox (
  issuer text not null,
  event_id uuid not null,
  body_hash text not null,
  opportunity_id uuid not null references public.credit_opportunities,
  received_at timestamptz not null default now(),
  primary key (issuer,event_id)
);
create table public.credit_opportunity_events (
  cursor bigint generated always as identity primary key,
  opportunity_id uuid not null references public.credit_opportunities,
  revision integer not null,
  event_type text not null,
  projection jsonb not null,
  actor uuid,
  recorded_at timestamptz not null default now(),
  unique (opportunity_id,revision)
);
create table public.credit_opportunity_formalizations (
  opportunity_id uuid primary key references public.credit_opportunities,
  requested_by uuid not null references auth.users,
  authorization_reference text not null check (length(authorization_reference) between 8 and 160),
  requested_at timestamptz not null default now()
);
create table public.credit_integration_nonces (
  issuer text not null,
  nonce uuid not null,
  seen_at timestamptz not null default now(),
  primary key (issuer,nonce)
);
create index credit_integration_nonce_time_idx on public.credit_integration_nonces (seen_at);

alter table public.credit_products enable row level security;
alter table public.credit_product_parameters enable row level security;
alter table public.credit_opportunities enable row level security;
alter table public.credit_opportunity_inbox enable row level security;
alter table public.credit_opportunity_events enable row level security;
alter table public.credit_opportunity_formalizations enable row level security;
alter table public.credit_integration_nonces enable row level security;
revoke all on public.credit_products, public.credit_product_parameters, public.credit_opportunities,
  public.credit_opportunity_inbox, public.credit_opportunity_events, public.credit_opportunity_formalizations,
  public.credit_integration_nonces from public, anon, authenticated;

create function public.credit_finance_admit(p_issuer text, p_nonce uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtextextended('finance-admission:' || p_issuer,0));
  delete from public.credit_integration_nonces where seen_at <= now() - interval '4 minutes';
  if (select count(*) from public.credit_integration_nonces where issuer=p_issuer and seen_at > now()-interval '1 minute') >= 300 then
    return 'rate';
  end if;
  insert into public.credit_integration_nonces(issuer,nonce) values(p_issuer,p_nonce) on conflict do nothing;
  if not found then return 'replay'; end if;
  return 'ok';
end $$;

create function public.credit_finance_receipt(p public.credit_opportunities) returns jsonb
language sql stable set search_path = '' as $$
  select jsonb_build_object('id',p.id,'source_opportunity_id',p.source_opportunity_id,
    'organization_id',p.organization_id,'revision',p.revision,'status',p.status,
    'updated_at',to_char(p.updated_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
    'assigned',p.assigned_to is not null)
$$;

create function public.credit_finance_record(p public.credit_opportunities, p_type text, p_actor uuid) returns void
language plpgsql set search_path = '' as $$
begin
  -- Serialize cursor allocation through commit so polling never skips a late commit.
  perform pg_advisory_xact_lock(hashtextextended('credit-finance-feed',0));
  insert into public.credit_opportunity_events(opportunity_id,revision,event_type,projection,actor)
    values (p.id,p.revision,p_type,public.credit_finance_receipt(p),p_actor);
end $$;

create function public.credit_finance_receive(p_issuer text, p_body jsonb, p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  v public.credit_opportunities;
  inbox public.credit_opportunity_inbox;
  root uuid := (p_body->>'source_opportunity_id')::uuid;
  org uuid := (p_body->>'organization_id')::uuid;
  event uuid := (p_body->>'event_id')::uuid;
  sanitized jsonb := p_body - 'event_id' - 'type';
  withdrawal boolean := p_body->>'type' = 'credit.sharing.withdrawn.v1';
begin
  perform pg_advisory_xact_lock(hashtextextended('credit-finance-event:' || p_issuer || ':' || event,0));
  select * into inbox from public.credit_opportunity_inbox where issuer=p_issuer and event_id=event;
  if found then
    if inbox.body_hash <> p_hash then return '{"error":"conflict"}'; end if;
    select * into strict v from public.credit_opportunities where id=inbox.opportunity_id;
    return public.credit_finance_receipt(v);
  end if;
  perform pg_advisory_xact_lock(hashtextextended('credit-finance:' || p_issuer || ':' || root,0));
  select * into v from public.credit_opportunities where issuer=p_issuer and source_opportunity_id=root for update;
  if not withdrawal and p_body->'estimate' is distinct from 'null'::jsonb and not exists (
    select 1 from public.credit_product_parameters p
    where p.id=(p_body#>>'{estimate,version_id}')::uuid and p.status='published'
      and p.valid_until>now() and p.valid_from<=now() and p.engine=p_body#>>'{estimate,engine}'
  ) then sanitized := jsonb_set(sanitized,'{estimate}','null'); end if;
  if found then
    if v.organization_id <> org then return '{"error":"conflict"}'; end if;
    if withdrawal and v.status <> 'withdrawn' then
      update public.credit_opportunities set payload=null, status='withdrawn', assigned_to=null,
        revision=revision+1, updated_at=clock_timestamp() where id=v.id returning * into v;
      perform public.credit_finance_record(v,'credit.sharing.withdrawn.v1',null);
    elsif not withdrawal and v.status <> 'withdrawn' and (v.payload - 'estimate') <> (sanitized - 'estimate') then
      return '{"error":"conflict"}';
    end if;
  else
    insert into public.credit_opportunities(issuer,source_opportunity_id,organization_id,product,payload,status)
      values(p_issuer,root,org,'real_estate_purchase_financing',
        case when not withdrawal then sanitized end,
        case when withdrawal then 'withdrawn' else 'received' end)
      returning * into v;
    perform public.credit_finance_record(v,case when withdrawal then 'credit.sharing.withdrawn.v1'
      else 'credit.opportunity.received.v1' end,null);
  end if;
  insert into public.credit_opportunity_inbox(issuer,event_id,body_hash,opportunity_id)
    values(p_issuer,event,p_hash,v.id);
  return public.credit_finance_receipt(v);
end $$;

create function public.credit_finance_read(p_issuer text, p_root uuid, p_org uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select public.credit_finance_receipt(o) from public.credit_opportunities o
  where o.issuer=p_issuer and o.source_opportunity_id=p_root and o.organization_id=p_org
$$;

create function public.credit_finance_changes(p_issuer text, p_after bigint, p_orgs uuid[]) returns jsonb
language sql stable security definer set search_path = '' as $$
  with page as (
    select e.cursor,e.event_type,e.projection from public.credit_opportunity_events e
    join public.credit_opportunities o on o.id=e.opportunity_id
    where o.issuer=p_issuer and o.organization_id=any(p_orgs) and e.cursor>p_after
    order by e.cursor limit 100
  )
  select jsonb_build_object('next',coalesce(max(cursor),p_after)::text,'items',coalesce(jsonb_agg(
    jsonb_build_object('cursor',cursor::text,'type',event_type,'receipt',projection) order by cursor),'[]')) from page
$$;

create function public.credit_finance_catalog() returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(jsonb_build_object('code',code,'label',label)),'[]') from public.credit_products
$$;

create function public.credit_finance_parameters() returns jsonb
language sql stable security definer set search_path = '' as $$
  with versions as materialized (
    select * from public.credit_product_parameters where status in ('published','revoked')
    order by (status='published' and valid_from<=now() and valid_until>now()) desc,version desc limit 500
  ), events as (
    select id,version,'credit.parameters.published.v1' as type,published_at as at from versions
    union all
    select id,version,'credit.parameters.revoked.v1',revoked_at from versions where revoked_at is not null
  )
  select jsonb_build_object('versions',(select coalesce(jsonb_agg(jsonb_build_object(
      'id',id,'product',product,'institution_id',institution_id,'version',version,'status',status,
      'valid_from',to_char(valid_from at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'valid_until',to_char(valid_until at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'published_at',to_char(published_at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
      'engine',engine,'source',source,'terms',terms) order by version),'[]') from versions),
    'events',(select coalesce(jsonb_agg(jsonb_build_object('parameter_id',id,'version',version,'type',type,
      'occurred_at',to_char(at at time zone 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"')) order by at,version),'[]') from events))
$$;

create function public.credit_finance_operator(p_actor uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists(select 1 from public.profiles p join public.user_roles r on r.user_id=p.id
    where p.id=p_actor and p.approval_status='approved' and r.role in ('admin','gerente'))
$$;

create function public.credit_finance_queue(p_actor uuid,p_search text, p_status text, p_id uuid default null) returns jsonb
language plpgsql stable security definer set search_path = '' as $$
declare result jsonb;
begin
  if not public.credit_finance_operator(p_actor) then raise insufficient_privilege; end if;
  select coalesce(jsonb_agg(to_jsonb(q) order by q.created_at desc,q.id),'[]') into result from (
    select id, status, assigned_to, revision, created_at, updated_at, payload,
      case when p_id is not null then (select jsonb_agg(jsonb_build_object('type',event_type,
        'status',projection->>'status','at',recorded_at) order by revision)
        from public.credit_opportunity_events where opportunity_id=o.id) end as history
    from public.credit_opportunities o
    where (p_status is null or status=p_status) and (p_id is null or id=p_id)
      and (nullif(p_search,'') is null or strpos(lower(concat_ws(' ',payload#>>'{interested,name}',
        payload#>>'{interested,email}',payload->>'organization',id::text)),lower(left(p_search,160))) > 0)
    order by created_at desc,id limit 100
  ) q;
  return result;
end $$;

create function public.credit_finance_operate(p_actor uuid,p_id uuid,p_revision integer,p_status text,p_assign boolean,
  p_authorization text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare v public.credit_opportunities; old_status text; kind text;
begin
  if not public.credit_finance_operator(p_actor) then raise insufficient_privilege; end if;
  select * into strict v from public.credit_opportunities where id=p_id for update;
  if v.revision<>p_revision or v.status='withdrawn' then raise exception 'Atualize a oportunidade' using errcode='PT409'; end if;
  old_status := v.status;
  if p_status <> old_status and not (
    (old_status='received' and p_status in ('in_service','not_interested','closed')) or
    (old_status='in_service' and p_status in ('qualifying','not_interested','closed')) or
    (old_status='qualifying' and p_status in ('qualified','not_interested','closed')) or
    (old_status='qualified' and p_status in ('formalization_pending','not_interested','closed')) or
    (old_status='formalization_pending' and p_status='closed')
  ) then raise exception 'Transição indisponível' using errcode='22023'; end if;
  if p_status='formalization_pending' and old_status<>p_status then
    insert into public.credit_opportunity_formalizations values(v.id,p_actor,trim(p_authorization),now());
  end if;
  if p_assign and p_actor is distinct from v.assigned_to then
    update public.credit_opportunities set assigned_to=p_actor,revision=revision+1,
      updated_at=clock_timestamp() where id=v.id returning * into v;
    perform public.credit_finance_record(v,'credit.opportunity.assignment_changed.v1',p_actor);
  end if;
  if old_status <> p_status then
    update public.credit_opportunities set status=p_status,revision=revision+1,
      updated_at=clock_timestamp() where id=v.id returning * into v;
    kind := case when p_status='formalization_pending' then 'credit.opportunity.formalization_requested.v1'
      else 'credit.opportunity.status_changed.v1' end;
    perform public.credit_finance_record(v,kind,p_actor);
  end if;
  return public.credit_finance_receipt(v);
end $$;

create function public.credit_finance_portal(p_issuer text,p_org uuid,p_broker uuid,p_manage boolean) returns jsonb
language sql stable security definer set search_path = '' as $$
  select coalesce(jsonb_agg(projection order by updated_at desc),'[]') from (
    select updated_at, public.credit_finance_receipt(o) as projection from public.credit_opportunities o
    where o.issuer=p_issuer and o.organization_id=p_org and o.status<>'withdrawn'
      and (p_manage or o.payload->>'broker_id'=p_broker::text)
    order by updated_at desc limit 100
  ) q
$$;

-- Publication is an explicit server-side workflow. Terms are parsed using the versioned
-- contract before an operator invokes this service RPC.
create function public.credit_finance_parameter_step(p_actor uuid,p_id uuid,p_step text,p_evidence text,p_draft jsonb) returns uuid
language plpgsql security definer set search_path = '' as $$
declare v public.credit_product_parameters;
begin
  if not exists(select 1 from public.profiles p join public.user_roles r on r.user_id=p.id
    where p.id=p_actor and p.approval_status='approved' and r.role='admin') then raise insufficient_privilege; end if;
  if p_step='draft' then
    insert into public.credit_product_parameters(product,institution_id,version,valid_from,valid_until,engine,source,terms,created_by)
      values(p_draft->>'product',(p_draft->>'institution_id')::uuid,(p_draft->>'version')::integer,
        (p_draft->>'valid_from')::timestamptz,(p_draft->>'valid_until')::timestamptz,
        p_draft->>'engine',p_draft->>'source',p_draft->'terms',p_actor) returning * into v;
  else
    select * into strict v from public.credit_product_parameters where id=p_id for update;
    if p_step='validate' and v.status='draft' then
      update public.credit_product_parameters set status='validated',validated_by=p_actor where id=v.id;
    elsif p_step='publish' and v.status='validated' and v.valid_until>now()
          and length(trim(p_evidence)) between 8 and 160 then
      update public.credit_product_parameters set status='published',published_at=clock_timestamp(),
        published_by=p_actor,approval_reference=trim(p_evidence) where id=v.id;
    elsif p_step='revoke' and v.status='published' then
      update public.credit_product_parameters set status='revoked',revoked_at=clock_timestamp(),revoked_by=p_actor where id=v.id;
    else raise exception 'Etapa indisponível' using errcode='22023';
    end if;
  end if;
  return v.id;
end $$;

revoke execute on function public.credit_finance_admit(text,uuid),
  public.credit_finance_receipt(public.credit_opportunities),public.credit_finance_record(public.credit_opportunities,text,uuid),
  public.credit_finance_receive(text,jsonb,text),public.credit_finance_read(text,uuid,uuid),
  public.credit_finance_changes(text,bigint,uuid[]),public.credit_finance_catalog(),public.credit_finance_parameters(),
  public.credit_finance_operator(uuid),public.credit_finance_queue(uuid,text,text,uuid),
  public.credit_finance_operate(uuid,uuid,integer,text,boolean,text),public.credit_finance_portal(text,uuid,uuid,boolean),
  public.credit_finance_parameter_step(uuid,uuid,text,text,jsonb) from public,anon,authenticated,service_role;
grant execute on function public.credit_finance_admit(text,uuid),public.credit_finance_receive(text,jsonb,text),
  public.credit_finance_read(text,uuid,uuid),public.credit_finance_changes(text,bigint,uuid[]),
  public.credit_finance_catalog(),public.credit_finance_parameters(),public.credit_finance_portal(text,uuid,uuid,boolean),
  public.credit_finance_parameter_step(uuid,uuid,text,text,jsonb) to service_role;
grant execute on function public.credit_finance_queue(uuid,text,text,uuid),
  public.credit_finance_operate(uuid,uuid,integer,text,boolean,text) to service_role;

-- Formal receipt is compatible with the existing request queue. It never writes to
-- Home Equity leads, loan contracts, analysis decisions or commissions.
create table public.credit_purchase_requests (
  id uuid primary key default gen_random_uuid(),
  source_request_id uuid not null unique,
  source_protocol text not null,
  organization_id uuid not null,
  opportunity_id uuid unique references public.credit_opportunities,
  body_hash text not null,
  payload jsonb not null,
  status text not null default 'received' check (status = 'received'),
  received_at timestamptz not null default now()
);
alter table public.credit_purchase_requests enable row level security;
revoke all on public.credit_purchase_requests from public,anon,authenticated;

create function public.credit_finance_receive_formal(p_issuer text,p_body jsonb,p_hash text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  req public.credit_purchase_requests;
  op public.credit_opportunities;
  v_source uuid := (p_body->>'request_id')::uuid;
  v_root uuid := (p_body->>'source_opportunity_id')::uuid;
  v_org uuid := (p_body#>>'{organization,id}')::uuid;
begin
  perform pg_advisory_xact_lock(hashtextextended('credit-formal:' || v_source,0));
  select * into req from public.credit_purchase_requests where source_request_id=v_source;
  if found then
    if req.body_hash <> p_hash or req.organization_id <> v_org then return '{"error":"conflict"}'; end if;
    return jsonb_build_object('id',req.id,'protocol',req.source_protocol);
  end if;
  if v_root is not null then
    select * into op from public.credit_opportunities where issuer=p_issuer and organization_id=v_org
      and source_opportunity_id=v_root and status='formalization_pending' for update;
    if not found or exists(select from public.credit_purchase_requests where opportunity_id=op.id) then return '{"error":"conflict"}'; end if;
  end if;
  insert into public.credit_purchase_requests(source_request_id,source_protocol,organization_id,opportunity_id,body_hash,payload)
    values(v_source,p_body->>'protocol',v_org,op.id,p_hash,p_body) returning * into req;
  return jsonb_build_object('id',req.id,'protocol',req.source_protocol);
end $$;
revoke execute on function public.credit_finance_receive_formal(text,jsonb,text) from public,anon,authenticated,service_role;
grant execute on function public.credit_finance_receive_formal(text,jsonb,text) to service_role;
