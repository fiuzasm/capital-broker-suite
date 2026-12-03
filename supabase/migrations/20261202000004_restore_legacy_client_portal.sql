-- Explicit access to an individual operation, based on a verified client account.
create table capital_private.legacy_client_access (
  id uuid primary key default gen_random_uuid(),
  account_id uuid not null references auth.users(id) on delete cascade,
  lead_id uuid not null references public.leads(id) on delete cascade,
  granted_at timestamptz not null default now(),
  granted_by uuid references auth.users(id) on delete set null,
  revoked_at timestamptz,
  unique(account_id,lead_id)
);
create table capital_private.legacy_client_updates (
  id uuid primary key default gen_random_uuid(),
  access_id uuid not null references capital_private.legacy_client_access(id) on delete cascade,
  created_at timestamptz not null default now(),
  status text not null,
  read_at timestamptz
);
create index legacy_client_updates_access_date on capital_private.legacy_client_updates(access_id,created_at desc);
create table capital_private.legacy_client_access_audit (
  id uuid primary key default gen_random_uuid(),
  lead_id uuid not null,
  account_id uuid not null,
  actor uuid not null,
  activity text not null check(activity in ('grant','revoke')),
  reason text not null,
  created_at timestamptz not null default now()
);
alter table capital_private.legacy_client_access enable row level security;
alter table capital_private.legacy_client_updates enable row level security;
alter table capital_private.legacy_client_access_audit enable row level security;
revoke all on capital_private.legacy_client_access,capital_private.legacy_client_updates,
  capital_private.legacy_client_access_audit from public,anon,authenticated,service_role;

create function capital_private.legacy_client_account(p_account uuid,p_email text) returns boolean
language sql stable security definer set search_path='' as $$
  select p_email is not null and exists (
    select 1 from auth.users u where u.id=p_account and u.email_confirmed_at is not null
      and nullif(lower(trim(u.email)),'')=nullif(lower(trim(p_email)),'')
      and (u.banned_until is null or u.banned_until < now())
  ) and not exists (select 1 from public.user_roles r where r.user_id=p_account and r.role in ('admin','gerente'))
    and not exists (select 1 from public.profiles p where p.id=p_account and p.approval_status='rejected')
    and not exists (select 1 from public.brokers b where b.user_id=p_account)
    and not exists (select 1 from public.broker_members m where m.member_user_id=p_account and m.status='active')
$$;
revoke all on function capital_private.legacy_client_account(uuid,text) from public,anon,authenticated,service_role;

create function public.legacy_client_access_manage(p_action text,p_lead uuid,p_email text,p_reason text)
returns boolean language plpgsql security definer set search_path='' as $$
declare
  v_account uuid;
  v_lead_email text;
  v_access uuid;
begin
  if not public.legacy_contract_admin() then raise insufficient_privilege; end if;
  if p_action is null or p_action not in ('grant','revoke') or
     length(trim(coalesce(p_reason,''))) not between 8 and 300 or
     length(trim(coalesce(p_email,''))) not between 5 and 160 then raise invalid_parameter_value; end if;
  select u.id into strict v_account from auth.users u where lower(trim(u.email))=lower(trim(p_email));
  select l.email into strict v_lead_email from public.leads l where l.id=p_lead for update;
  if p_action='grant' then
    if not capital_private.legacy_client_account(v_account,v_lead_email) then raise insufficient_privilege; end if;
    insert into capital_private.legacy_client_access(account_id,lead_id,granted_by)
      values(v_account,p_lead,auth.uid())
    on conflict(account_id,lead_id) do update set revoked_at=null,granted_at=now(),granted_by=auth.uid()
      where capital_private.legacy_client_access.revoked_at is not null
    returning id into v_access;
    if v_access is not null then
      insert into capital_private.legacy_client_updates(access_id,status) values(v_access,'access_granted');
    end if;
  else
    update capital_private.legacy_client_access set revoked_at=now()
      where lead_id=p_lead and account_id=v_account and revoked_at is null returning id into v_access;
  end if;
  if v_access is not null then
    insert into capital_private.legacy_client_access_audit(lead_id,account_id,actor,activity,reason)
      values(p_lead,v_account,auth.uid(),p_action,trim(p_reason));
  end if;
  return v_access is not null;
end $$;
revoke all on function public.legacy_client_access_manage(text,uuid,text,text) from public,anon;
grant execute on function public.legacy_client_access_manage(text,uuid,text,text) to authenticated;

create function capital_private.legacy_client_visible_access() returns setof capital_private.legacy_client_access
language sql stable security definer set search_path='' as $$
  select a.* from capital_private.legacy_client_access a join public.leads l on l.id=a.lead_id
    where a.account_id=auth.uid() and a.revoked_at is null
      and capital_private.legacy_client_account(a.account_id,l.email)
$$;
revoke all on function capital_private.legacy_client_visible_access() from public,anon,authenticated,service_role;

create function public.legacy_client_summary() returns jsonb
language sql stable security definer set search_path='' as $$
  with access as materialized (select * from capital_private.legacy_client_visible_access()),
  operations as (
    select jsonb_build_object('id',a.id,'number',l.operation_id,'operation_type',l.operation_type,
      'status',l.status,'requested',l.desired_credit,'created_at',l.created_at,'updated_at',l.updated_at) as info
    from access a join public.leads l on l.id=a.lead_id order by l.updated_at desc limit 100
  ),
  notifications as (
    select jsonb_build_object('id',n.id,'status',n.status,'created_at',n.created_at,'read_at',n.read_at) as info
    from access a join capital_private.legacy_client_updates n on n.access_id=a.id
      where n.created_at>=a.granted_at order by n.created_at desc limit 100
  )
  select case when exists(select 1 from access) then jsonb_build_object(
    'email',u.email,
    'operations',coalesce((select jsonb_agg(info) from operations),'[]'::jsonb),
    'notifications',coalesce((select jsonb_agg(info) from notifications),'[]'::jsonb)
  ) end
  from auth.users u where u.id=auth.uid()
$$;
revoke all on function public.legacy_client_summary() from public,anon;
grant execute on function public.legacy_client_summary() to authenticated;

create function public.legacy_client_read_update(p_update uuid) returns boolean
language plpgsql security definer set search_path='' as $$
begin
  update capital_private.legacy_client_updates n set read_at=now()
    from capital_private.legacy_client_visible_access() a where n.id=p_update and n.read_at is null
      and n.access_id=a.id and n.created_at>=a.granted_at;
  return found;
end $$;
revoke all on function public.legacy_client_read_update(uuid) from public,anon;
grant execute on function public.legacy_client_read_update(uuid) to authenticated;

create function capital_private.legacy_client_status_update() returns trigger
language plpgsql security definer set search_path='' as $$
begin
  insert into capital_private.legacy_client_updates(access_id,status)
    select a.id,new.status::text from capital_private.legacy_client_access a
    where a.lead_id=new.id and a.revoked_at is null;
  return new;
end $$;
revoke all on function capital_private.legacy_client_status_update() from public,anon,authenticated,service_role;
create trigger legacy_client_status_update after update of status on public.leads
  for each row when (old.status is distinct from new.status) execute function capital_private.legacy_client_status_update();
