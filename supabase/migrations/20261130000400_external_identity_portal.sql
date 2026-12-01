create table capital_private.external_identities (
  id uuid primary key default gen_random_uuid(),
  issuer text not null,
  subject uuid not null,
  legacy_user_id uuid unique references auth.users(id) on delete set null,
  legacy_ended boolean not null default false,
  unique (issuer,subject)
);
create table capital_private.external_organizations (
  issuer text not null,
  source_id uuid not null,
  primary key(issuer,source_id)
);
create table capital_private.external_grants (
  id uuid primary key default gen_random_uuid(),
  identity_id uuid not null references capital_private.external_identities(id),
  issuer text not null,
  organization uuid not null,
  source_revision bigint not null,
  role text not null check (role in ('org_admin','manager','broker')),
  suspended boolean not null default false,
  minimum_revision bigint not null default 1,
  unique (identity_id,organization),
  foreign key (issuer,organization) references capital_private.external_organizations(issuer,source_id)
);
create table capital_private.external_acceptances (
  grant_id uuid not null references capital_private.external_grants(id),
  notice text not null,
  purpose text not null check (purpose='integrated_portal_access'),
  accepted_at timestamptz not null default clock_timestamp(),
  primary key(grant_id,notice)
);
create table capital_private.external_flows (
  browser_hash text primary key,
  launch text not null,
  state text not null,
  verifier text not null,
  expires_at timestamptz not null default clock_timestamp()+interval '3 minutes'
);
create table capital_private.external_confirmations (
  token_hash text primary key,
  issuer text not null,
  claims jsonb not null,
  expires_at timestamptz not null default clock_timestamp()+interval '3 minutes'
);
create table capital_private.external_sessions (
  token_hash text primary key,
  grant_id uuid not null references capital_private.external_grants(id),
  source_session uuid not null,
  source_revision bigint not null,
  source_authenticated_at timestamptz not null,
  display_name text not null,
  organization_name text not null,
  notice text not null,
  expires_at timestamptz not null default clock_timestamp()+interval '8 hours',
  revoked_at timestamptz
);
create index external_sessions_grant on capital_private.external_sessions(grant_id,source_revision);
create index external_sessions_expiry on capital_private.external_sessions(expires_at);
create table capital_private.external_link_limits (
  identity_id uuid not null references capital_private.external_identities(id),
  window_start timestamptz not null,
  attempts integer not null,
  primary key(identity_id,window_start)
);
create table capital_private.external_identity_history (
  id bigint generated always as identity primary key,
  identity_id uuid not null references capital_private.external_identities(id),
  grant_id uuid references capital_private.external_grants(id),
  event text not null,
  actor uuid,
  source_revision bigint,
  recorded_at timestamptz not null default clock_timestamp()
);
revoke all on capital_private.external_identities, capital_private.external_organizations, capital_private.external_grants,
  capital_private.external_acceptances, capital_private.external_flows, capital_private.external_confirmations,
  capital_private.external_sessions, capital_private.external_identity_history, capital_private.external_link_limits from public, anon, authenticated, service_role;

create function capital_private.external_legacy_deleted() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.legacy_ended := true;
  insert into capital_private.external_identity_history(identity_id,event) values(old.id,'legacy_ended');
  return new;
end
$$;
revoke execute on function capital_private.external_legacy_deleted() from public,anon,authenticated,service_role;
create trigger external_legacy_deleted before update of legacy_user_id on capital_private.external_identities
for each row when (old.legacy_user_id is not null and new.legacy_user_id is null)
execute function capital_private.external_legacy_deleted();

create function capital_private.external_legacy_suspended() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if tg_table_name='profiles' then
    if old.approval_status=new.approval_status or new.approval_status='approved' then return null; end if;
  elsif new.banned_until is null or new.banned_until<=clock_timestamp() then return null;
  end if;
  with revoked as (
    update capital_private.external_sessions s set revoked_at=clock_timestamp()
    from capital_private.external_grants g join capital_private.external_identities i on i.id=g.identity_id
    where s.grant_id=g.id and i.legacy_user_id=new.id and s.revoked_at is null
    returning g.id,g.identity_id
  )
  insert into capital_private.external_identity_history(identity_id,grant_id,event)
  select distinct identity_id,id,'legacy_suspended' from revoked;
  return null;
end
$$;
revoke execute on function capital_private.external_legacy_suspended() from public,anon,authenticated,service_role;
create trigger external_profile_suspended after update of approval_status on public.profiles
for each row execute function capital_private.external_legacy_suspended();
create trigger external_auth_banned after update of banned_until on auth.users
for each row execute function capital_private.external_legacy_suspended();

create function public.identity_portal_flow_create(p_browser text,p_launch text,p_state text,p_verifier text)
returns boolean language sql security definer set search_path = '' as $$
  insert into capital_private.external_flows(browser_hash,launch,state,verifier) values(p_browser,p_launch,p_state,p_verifier)
  returning true;
$$;
create function public.identity_portal_flow_take(p_browser text,p_state text)
returns jsonb language sql security definer set search_path = '' as $$
  delete from capital_private.external_flows
  where browser_hash=p_browser and state=p_state and expires_at>clock_timestamp()
  returning jsonb_build_object('launch',launch,'verifier',verifier);
$$;

create function capital_private.external_legacy_active(p_user uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select p_user is null or exists (
    select from public.profiles p join auth.users u on u.id=p.id
    where p.id=p_user and p.approval_status='approved'
      and (u.banned_until is null or u.banned_until<=statement_timestamp())
  );
$$;

create function capital_private.external_open(
  p_issuer text,p_claims jsonb,p_session text,p_notice text,p_provision boolean,p_accept boolean
) returns text language plpgsql security definer set search_path = '' as $$
declare
  external_user capital_private.external_identities;
  grant_row capital_private.external_grants;
  source_org uuid := (p_claims->>'org')::uuid;
  source_subject uuid := (p_claims->>'sub')::uuid;
  revision bigint := (p_claims->>'revision')::bigint;
  source_role text := p_claims->>'role';
begin
  -- Lock an existing principal across organizations for any changes to its association.
  select * into external_user from capital_private.external_identities
  where issuer=p_issuer and subject=source_subject for update;
  if found then
    if (external_user.legacy_ended or not capital_private.external_legacy_active(external_user.legacy_user_id)) then return 'revoked'; end if;
    select * into grant_row from capital_private.external_grants
    where identity_id=external_user.id and organization=source_org for update;
    if found and (grant_row.suspended or greatest(grant_row.source_revision,grant_row.minimum_revision)>revision) then return 'revoked'; end if;
  end if;
  if grant_row.id is null and not p_provision then return 'unavailable'; end if;
  if not p_accept and not exists(select from capital_private.external_acceptances
    where grant_id=grant_row.id and notice=p_notice) then return 'confirm'; end if;

  if external_user.id is null then
    insert into capital_private.external_identities(issuer,subject) values(p_issuer,source_subject)
    on conflict(issuer,subject) do nothing;
    select * into external_user from capital_private.external_identities
    where issuer=p_issuer and subject=source_subject for update;
    if (external_user.legacy_ended or not capital_private.external_legacy_active(external_user.legacy_user_id)) then return 'revoked'; end if;
  end if;
  if grant_row.id is null then
    insert into capital_private.external_organizations(issuer,source_id) values(p_issuer,source_org) on conflict do nothing;
    insert into capital_private.external_grants(identity_id,issuer,organization,source_revision,role)
    values(external_user.id,p_issuer,source_org,revision,source_role)
    on conflict(identity_id,organization) do nothing;
    if found then
      insert into capital_private.external_identity_history(identity_id,grant_id,event,source_revision)
      select identity_id,id,'grant_created',revision from capital_private.external_grants
      where identity_id=external_user.id and organization=source_org;
    end if;
    select * into grant_row from capital_private.external_grants
    where identity_id=external_user.id and organization=source_org for update;
  end if;
  if grant_row.suspended or greatest(grant_row.source_revision,grant_row.minimum_revision)>revision then return 'revoked'; end if;
  if revision>grant_row.source_revision then
    update capital_private.external_grants set source_revision=revision,role=source_role where id=grant_row.id;
    update capital_private.external_sessions set revoked_at=clock_timestamp()
      where grant_id=grant_row.id and source_revision<revision and revoked_at is null;
    insert into capital_private.external_identity_history(identity_id,grant_id,event,source_revision)
    values(external_user.id,grant_row.id,'grant_updated',revision);
  end if;
  if p_accept then
    insert into capital_private.external_acceptances(grant_id,notice,purpose)
    values(grant_row.id,p_notice,'integrated_portal_access') on conflict do nothing;
  end if;
  insert into capital_private.external_sessions(
    token_hash,grant_id,source_session,source_revision,source_authenticated_at,display_name,organization_name,notice
  ) values(p_session,grant_row.id,(p_claims->>'sid')::uuid,revision,to_timestamp((p_claims->>'authenticated_at')::double precision),
    p_claims->>'name',p_claims->>'organization',p_notice);
  return 'active';
end
$$;

create function public.identity_portal_receive(
  p_issuer text,p_claims jsonb,p_session text,p_confirmation text,p_notice text,p_provision boolean
) returns text language plpgsql security definer set search_path = '' as $$
declare result text;
begin
  result := capital_private.external_open(p_issuer,p_claims,p_session,p_notice,p_provision,false);
  if result='confirm' then
    insert into capital_private.external_confirmations(token_hash,issuer,claims) values(p_confirmation,p_issuer,p_claims);
  end if;
  return result;
end
$$;

create function public.identity_portal_confirmation(p_token text,p_take boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare confirmation capital_private.external_confirmations;
begin
  if p_take then
    delete from capital_private.external_confirmations where token_hash=p_token and expires_at>clock_timestamp()
    returning * into confirmation;
  else
    select * into confirmation from capital_private.external_confirmations where token_hash=p_token and expires_at>clock_timestamp();
  end if;
  return confirmation.claims;
end
$$;
create function public.identity_portal_accept(
  p_issuer text,p_claims jsonb,p_session text,p_notice text,p_provision boolean
) returns text language sql security definer set search_path = '' as $$
  select capital_private.external_open(p_issuer,p_claims,p_session,p_notice,p_provision,true);
$$;

create function public.identity_portal_read(p_token text,p_issuer text,p_notice text) returns jsonb
language sql stable security definer set search_path = '' as $$
  select case
    when s.expires_at<=statement_timestamp() or s.notice<>p_notice then '{"status":"expired"}'::jsonb
    when s.revoked_at is not null or g.suspended or g.source_revision<>s.source_revision or s.source_revision<g.minimum_revision
      or i.legacy_ended or not capital_private.external_legacy_active(i.legacy_user_id) then '{"status":"revoked"}'::jsonb
    else jsonb_build_object('status','active','sub',i.subject,'org',g.organization,'sid',s.source_session,
      'revision',s.source_revision::text,'authenticated_at',floor(extract(epoch from s.source_authenticated_at))::bigint,
      'role',g.role,'name',s.display_name,'organization',s.organization_name,'linked',i.legacy_user_id is not null)
    end
  from capital_private.external_sessions s
  join capital_private.external_grants g on g.id=s.grant_id
  join capital_private.external_identities i on i.id=g.identity_id
  where s.token_hash=p_token and i.issuer=p_issuer;
$$;

create function public.identity_portal_reconcile(p_token text,p_issuer text,p_new_revision bigint) returns void
language plpgsql security definer set search_path = '' as $$
declare
  grant_row capital_private.external_grants;
  session_row capital_private.external_sessions;
begin
  select s.* into session_row from capital_private.external_sessions s
  join capital_private.external_grants g on g.id=s.grant_id and g.issuer=p_issuer
  where s.token_hash=p_token;
  if not found then return; end if;
  select * into grant_row from capital_private.external_grants where id=session_row.grant_id for update;
  update capital_private.external_grants set minimum_revision=p_new_revision
    where id=grant_row.id and p_new_revision>minimum_revision;
  update capital_private.external_sessions set revoked_at=clock_timestamp()
    where revoked_at is null and (token_hash=p_token or (grant_id=grant_row.id and source_revision<p_new_revision));
  if found then
    insert into capital_private.external_identity_history(identity_id,grant_id,event,source_revision)
    values(grant_row.identity_id,grant_row.id,'origin_revoked',p_new_revision);
  end if;
end
$$;

create function public.identity_portal_logout(p_token text,p_issuer text) returns void
language plpgsql security definer set search_path = '' as $$
declare
  target uuid;
begin
  update capital_private.external_sessions s set revoked_at=clock_timestamp()
  from capital_private.external_grants g
  where s.token_hash=p_token and g.id=s.grant_id and g.issuer=p_issuer and s.revoked_at is null
  returning g.id into target;
  if found then
    insert into capital_private.external_identity_history(identity_id,grant_id,event)
    select identity_id,id,'session_logout' from capital_private.external_grants where id=target;
  end if;
end
$$;

create function public.identity_portal_legacy_policy(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when p_user is null or not capital_private.external_legacy_active(p_user) then 'denied'
    when exists(select from public.user_roles where user_id=p_user and role in ('admin','gerente'))
      or exists(select from auth.mfa_factors where user_id=p_user and status='verified') then 'aal2'
    else 'aal1' end;
$$;

create function public.identity_portal_link_budget(p_token text,p_issuer text) returns boolean
language sql security definer set search_path = '' as $$
  with budget as (
    insert into capital_private.external_link_limits(identity_id,window_start,attempts)
    select g.identity_id,date_bin(interval '10 minutes',clock_timestamp(),'2000-01-01'::timestamptz),1
    from capital_private.external_sessions s join capital_private.external_grants g on g.id=s.grant_id
    where s.token_hash=p_token and g.issuer=p_issuer and s.revoked_at is null and s.expires_at>clock_timestamp()
    on conflict(identity_id,window_start) do update set attempts=external_link_limits.attempts+1
    where external_link_limits.attempts<6 returning 1
  ) select exists(select from budget);
$$;

create function public.identity_portal_revoke_scope(p_issuer text,p_sub uuid,p_org uuid,p_revision bigint)
returns void language plpgsql security definer set search_path = '' as $$
declare target capital_private.external_grants;
begin
  update capital_private.external_grants g set minimum_revision=p_revision
  from capital_private.external_identities i
  where i.id=g.identity_id and i.issuer=p_issuer and i.subject=p_sub
    and g.organization=p_org and p_revision>g.minimum_revision
  returning g.* into target;
  if not found then return; end if;
  update capital_private.external_sessions set revoked_at=clock_timestamp()
    where grant_id=target.id and source_revision<p_revision and revoked_at is null;
  insert into capital_private.external_identity_history(identity_id,grant_id,event,source_revision)
  values(target.identity_id,target.id,'scope_invalidated',p_revision);
end
$$;

create function public.identity_portal_link(
  p_token text,p_issuer text,p_notice text,p_user uuid,p_legacy_session uuid,p_aal text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  session_row capital_private.external_sessions;
  grant_row capital_private.external_grants;
  external_user capital_private.external_identities;
  required_aal text;
begin
  select s.* into session_row from capital_private.external_sessions s
  join capital_private.external_grants g on g.id=s.grant_id and g.issuer=p_issuer
  where s.token_hash=p_token;
  if not found then return false; end if;
  select * into external_user from capital_private.external_identities
  where id=(select identity_id from capital_private.external_grants where id=session_row.grant_id) for update;
  select * into grant_row from capital_private.external_grants where id=session_row.grant_id for update;
  required_aal := public.identity_portal_legacy_policy(p_user);
  if required_aal='denied' or p_aal not in ('aal1','aal2') or (required_aal='aal2' and p_aal<>'aal2')
    or not exists(select from auth.sessions s where s.id=p_legacy_session and s.user_id=p_user
      and s.created_at>clock_timestamp()-interval '10 minutes')
    or session_row.source_authenticated_at<=clock_timestamp()-interval '10 minutes'
    or coalesce(public.identity_portal_read(p_token,p_issuer,p_notice)->>'status','invalid')<>'active'
  then return false; end if;
  if external_user.legacy_user_id is not null then return external_user.legacy_user_id=p_user; end if;
  update capital_private.external_identities set legacy_user_id=p_user where id=external_user.id;
  insert into capital_private.external_identity_history(identity_id,grant_id,event,actor)
  values(external_user.id,grant_row.id,'legacy_linked',p_user);
  return true;
exception when unique_violation then
  return false;
end
$$;

create function public.identity_portal_suspend(p_grant uuid,p_suspended boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare target capital_private.external_grants;
begin
  if not public.has_role(auth.uid(),'admin') or coalesce(auth.jwt()->>'aal','')<>'aal2' then
    raise exception 'identity_forbidden' using errcode='42501';
  end if;
  update capital_private.external_grants set suspended=p_suspended
    where id=p_grant and suspended is distinct from p_suspended returning * into target;
  if not found then return false; end if;
  update capital_private.external_sessions set revoked_at=clock_timestamp()
    where grant_id=p_grant and revoked_at is null;
  insert into capital_private.external_identity_history(identity_id,grant_id,event,actor)
  values(target.identity_id,target.id,case when p_suspended then 'grant_suspended' else 'grant_restored' end,auth.uid());
  return true;
end
$$;

create function public.identity_portal_prune() returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from capital_private.external_link_limits where window_start<clock_timestamp()-interval '1 hour';
  delete from capital_private.external_flows where expires_at<=clock_timestamp();
  delete from capital_private.external_confirmations where expires_at<=clock_timestamp();
  delete from capital_private.external_sessions where expires_at<clock_timestamp()-interval '1 day';
end
$$;

revoke execute on function capital_private.external_legacy_active(uuid),
  capital_private.external_open(text,jsonb,text,text,boolean,boolean) from public,anon,authenticated,service_role;
revoke execute on function public.identity_portal_flow_create(text,text,text,text),public.identity_portal_flow_take(text,text),
  public.identity_portal_receive(text,jsonb,text,text,text,boolean),public.identity_portal_confirmation(text,boolean),
  public.identity_portal_accept(text,jsonb,text,text,boolean),public.identity_portal_read(text,text,text),
  public.identity_portal_reconcile(text,text,bigint),public.identity_portal_logout(text,text),
  public.identity_portal_legacy_policy(uuid),public.identity_portal_link(text,text,text,uuid,uuid,text),
  public.identity_portal_link_budget(text,text),public.identity_portal_revoke_scope(text,uuid,uuid,bigint),
  public.identity_portal_suspend(uuid,boolean),public.identity_portal_prune()
  from public,anon,authenticated,service_role;
grant execute on function public.identity_portal_flow_create(text,text,text,text),public.identity_portal_flow_take(text,text),
  public.identity_portal_receive(text,jsonb,text,text,text,boolean),public.identity_portal_confirmation(text,boolean),
  public.identity_portal_accept(text,jsonb,text,text,boolean),public.identity_portal_read(text,text,text),
  public.identity_portal_reconcile(text,text,bigint),public.identity_portal_logout(text,text),
  public.identity_portal_legacy_policy(uuid),public.identity_portal_link(text,text,text,uuid,uuid,text),
  public.identity_portal_link_budget(text,text),public.identity_portal_revoke_scope(text,uuid,uuid,bigint),
  public.identity_portal_prune() to service_role;
grant execute on function public.identity_portal_suspend(uuid,boolean) to authenticated;

select cron.schedule('external-identity-prune','15 * * * *',$$select public.identity_portal_prune();$$);
