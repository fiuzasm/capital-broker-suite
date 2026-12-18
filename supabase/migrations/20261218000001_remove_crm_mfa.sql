-- Remove application-level MFA requirements; active accounts, roles and scopes remain mandatory.

begin;

create or replace function public.admin_can_manage_users()
RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

create or replace function capital_private.require_user_administration()
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  -- Serialize privilege changes and check authorization again after waiting.
  PERFORM pg_advisory_xact_lock(6474281);
  IF NOT public.admin_can_manage_users() THEN
    RAISE EXCEPTION 'Acesso administrativo insuficiente' USING ERRCODE = '42501';
  END IF;
END;
$$;

create or replace function public.bank_integration_admin()
RETURNS boolean LANGUAGE sql STABLE SET search_path = '' AS $$
  SELECT public.has_role(auth.uid(), 'admin')
$$;

create or replace function public.legacy_contract_admin() returns boolean language sql stable security definer set search_path='' as $$
  select public.is_operational_user()
    and public.has_role(auth.uid(),'admin'::public.app_role)
$$;

create or replace function public.identity_portal_legacy_policy(p_user uuid) returns text
language sql stable security definer set search_path = '' as $$
  select case when p_user is null or not capital_private.external_legacy_active(p_user) then 'denied'
    else 'aal1' end;
$$;

create or replace function public.identity_portal_link(
  p_token text,p_issuer text,p_notice text,p_user uuid,p_legacy_session uuid,p_aal text
) returns boolean language plpgsql security definer set search_path = '' as $$
declare
  session_row capital_private.external_sessions;
  grant_row capital_private.external_grants;
  external_user capital_private.external_identities;
  legacy_policy text;
begin
  select s.* into session_row from capital_private.external_sessions s
  join capital_private.external_grants g on g.id=s.grant_id and g.issuer=p_issuer
  where s.token_hash=p_token;
  if not found then return false; end if;
  select * into external_user from capital_private.external_identities
  where id=(select identity_id from capital_private.external_grants where id=session_row.grant_id) for update;
  select * into grant_row from capital_private.external_grants where id=session_row.grant_id for update;
  legacy_policy := public.identity_portal_legacy_policy(p_user);
  if legacy_policy='denied' or p_aal not in ('aal1','aal2')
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

create or replace function public.identity_portal_suspend(p_grant uuid,p_suspended boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare target capital_private.external_grants;
begin
  if not public.has_role(auth.uid(),'admin') then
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

create or replace function capital_private.partner_actor(p_sensitive boolean,p_financial boolean default false) returns uuid
language plpgsql stable security definer set search_path = '' as $$
begin
  if not capital_private.partner_enabled('funnel') or not public.can_operate_commercial_leads()
     or (p_financial and not exists(select from capital_private.partner_financial_operators where user_id=auth.uid()))
  then raise insufficient_privilege; end if;
  return auth.uid();
end $$;

create or replace function public.partner_capabilities() returns jsonb
language sql stable security definer set search_path = '' as $$
  select case when capital_private.partner_enabled('funnel') and public.can_operate_commercial_leads()
    then jsonb_build_object('funnel',true,'opportunities',capital_private.partner_enabled('opportunities'),
      'finance',capital_private.partner_enabled('commissions') and exists(
        select from capital_private.partner_financial_operators where user_id=auth.uid())) else '{}'::jsonb end
$$;

create or replace function public.archive_legacy_lead_document(p_lead uuid,p_name text) returns integer
language plpgsql security definer set search_path='' as $$
declare
  v_versions uuid[];
  v_archived timestamptz := clock_timestamp();
begin
  if not public.is_operational_user()
     or not public.can_access_lead_file(auth.uid(),p_lead) then raise insufficient_privilege; end if;
  if p_name is null or length(p_name) not between 1 and 250 then raise invalid_parameter_value; end if;
  perform pg_advisory_xact_lock(hashtextextended(p_lead||':'||p_name,0));
  if not exists(select from public.document_versions where lead_id=p_lead and doc_name=p_name
     and file_path like 'leads/%') then raise invalid_parameter_value; end if;
  with archived as (
    update public.document_versions set archived_at=v_archived,is_current=false
      where lead_id=p_lead and doc_name=p_name and archived_at is null
      returning id
  )
  select array_agg(id) into v_versions from archived;
  if v_versions is null then return 0; end if;
  insert into capital_private.legacy_document_archive_audit(lead_id,document_name,versions,actor,archived_at)
    values(p_lead,p_name,v_versions,auth.uid(),v_archived);
  return cardinality(v_versions);
end $$;

create or replace function public.commercial_launch_status()
returns jsonb
language plpgsql stable security definer set search_path = ''
as $$
begin
  if not public.is_operational_user()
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

create or replace function public.legacy_lead_import(p_rows jsonb, p_commit boolean default false)
returns jsonb
language plpgsql security definer set search_path = ''
as $$
declare
  v_actor uuid := auth.uid();
  v_staff boolean := public.is_admin_or_manager(v_actor);
  v_digits text;
  v_phone text;
  v_email text;
  v_name text;
  v_name_key text;
  v_broker_name text;
  v_broker uuid;
  v_broker_count bigint;
  v_default_broker uuid;
  v_id uuid;
  v_row jsonb;
  v_number int := 0;
  v_result jsonb := '[]';
  v_fields text[] := array['property_value','desired_credit','monthly_income'];
  v_field text;
  v_errors text[];
  v_seen_phone text[] := '{}';
  v_seen_name text[] := '{}';
  v_inserted int := 0;
begin
  if not coalesce(public.is_operational_user(),false) then
    raise insufficient_privilege;
  end if;
  if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500
    or pg_column_size(p_rows)>1048576 then raise invalid_parameter_value; end if;
  if not v_staff then
    select b.id into v_default_broker from public.brokers b where b.user_id=v_actor and b.status='ativo' order by b.id limit 1;
    if v_default_broker is null then
      select min(broker_id::text)::uuid into v_default_broker
        from public.get_member_broker_ids(v_actor) as membership(broker_id)
        having count(*)=1;
    end if;
    if v_default_broker is null or not public.can_access_broker(v_default_broker) then
      raise insufficient_privilege;
    end if;
  end if;
  if p_commit then perform pg_advisory_xact_lock(741228154606::bigint); end if;

  for v_row in select value from jsonb_array_elements(p_rows) loop
    v_number := v_number+1;
    v_errors := '{}';
    v_name := btrim(coalesce(v_row->>'client_name',''));
    v_digits := regexp_replace(coalesce(v_row->>'phone',''),'[^0-9]','','g');
    if char_length(v_digits) in (12,13) and left(v_digits,2)='55' then v_digits := substr(v_digits,3); end if;
    v_phone := nullif(v_digits,'');
    v_email := nullif(lower(btrim(coalesce(v_row->>'email',''))),'');
    v_name_key := lower(regexp_replace(v_name,'[[:space:]]+',' ','g'));
    v_broker_name := nullif(btrim(coalesce(v_row->>'broker','')),'');
    v_broker := v_default_broker;

    if char_length(v_name) not between 2 and 160 then v_errors := array_append(v_errors,'nome_invalido'); end if;
    if nullif(btrim(v_row->>'phone'),'') is not null and
      (v_phone is null or char_length(v_phone) not in (10,11)) then
      v_errors := array_append(v_errors,'telefone_invalido');
    end if;
    if v_email is not null and (char_length(v_email)>254 or v_email !~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$') then
      v_errors := array_append(v_errors,'email_invalido');
    end if;
    if coalesce(v_row->>'client_type','') not in ('','PF','PJ') then v_errors := array_append(v_errors,'tipo_invalido'); end if;
    if char_length(coalesce(v_row->>'city',''))>160 or char_length(coalesce(v_row->>'internal_notes',''))>2000 then
      v_errors := array_append(v_errors,'texto_longo');
    end if;
    foreach v_field in array v_fields loop
      if nullif(v_row->>v_field,'') is not null and v_row->>v_field !~ '^[0-9]{1,12}(\.[0-9]{1,2})?$' then
        v_errors := array_append(v_errors,v_field||'_invalido');
      end if;
    end loop;
    if v_staff and v_broker_name is not null then
      select count(*), min(b.id::text)::uuid into v_broker_count,v_broker
      from public.brokers b where lower(btrim(b.full_name))=lower(v_broker_name);
      if v_broker_count<>1 then v_errors := array_append(v_errors,'corretor_invalido'); end if;
    end if;
    if not v_staff and v_broker_name is not null and not exists (
      select from public.brokers b where b.id=v_default_broker and lower(btrim(b.full_name))=lower(v_broker_name)
    ) then v_errors := array_append(v_errors,'corretor_fora_escopo'); end if;

    if cardinality(v_errors)=0 then
      if (v_phone is not null and v_phone=any(v_seen_phone)) or
         (v_phone is null and v_name_key=any(v_seen_name)) or exists (
        select from public.leads l
        cross join lateral (select regexp_replace(coalesce(l.phone,''),'[^0-9]','','g') as digits) normalized
        where public.can_access_broker(l.broker_id) and (
          (v_phone is not null and v_phone=case when char_length(normalized.digits) in (12,13)
            and left(normalized.digits,2)='55' then substr(normalized.digits,3) else normalized.digits end)
          or (v_phone is null and normalized.digits='' and
            lower(regexp_replace(btrim(l.client_name),'[[:space:]]+',' ','g'))=v_name_key))
      ) then v_errors := array_append(v_errors,'duplicado'); end if;
    end if;

    if cardinality(v_errors)=0 then
      if v_phone is not null then v_seen_phone := array_append(v_seen_phone,v_phone);
      else v_seen_name := array_append(v_seen_name,v_name_key); end if;
      if p_commit then
        insert into public.leads(client_name,client_type,phone,email,city,broker_id,property_value,desired_credit,
          monthly_income,status,origin,internal_notes)
        values(v_name,coalesce(nullif(v_row->>'client_type',''),'PF')::public.client_type,v_phone,v_email,
          nullif(v_row->>'city',''),v_broker,nullif(v_row->>'property_value','')::numeric,
          nullif(v_row->>'desired_credit','')::numeric,nullif(v_row->>'monthly_income','')::numeric,
          'novo_lead','importacao_planilha',nullif(v_row->>'internal_notes','')) returning id into v_id;
        insert into public.proposal_history(lead_id,user_id,action,details)
          values(v_id,v_actor,'lead_imported',jsonb_build_object('line',v_number,'source','spreadsheet'));
        v_inserted := v_inserted+1;
      end if;
    end if;
    v_result := v_result || jsonb_build_array(jsonb_build_object('row',v_number,'errors',v_errors));
  end loop;
  return jsonb_build_object('rows',v_result,'inserted',v_inserted);
end;
$$;

update capital_private.admin_mfa_policy set require_aal2=false;

commit;
